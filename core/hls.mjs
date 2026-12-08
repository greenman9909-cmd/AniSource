// HLS playlist parsing and rewriting onto relay URLs.

export function parseAttributes(text) {
  const attrs = {};
  let index = 0;
  while (index < text.length) {
    const equals = text.indexOf('=', index);
    if (equals === -1) break;
    const key = text.slice(index, equals).trim().toUpperCase();
    let value = '';
    if (text[equals + 1] === '"') {
      const end = text.indexOf('"', equals + 2);
      value = text.slice(equals + 2, end === -1 ? undefined : end);
      index = end === -1 ? text.length : end + 1;
    } else {
      const comma = text.indexOf(',', equals + 1);
      value = text.slice(equals + 1, comma === -1 ? undefined : comma);
      index = comma === -1 ? text.length : comma;
    }
    if (key) attrs[key] = value;
    if (text[index] === ',') index += 1;
  }
  return attrs;
}

function variantEntry(attrs) {
  const [width, height] = String(attrs.RESOLUTION ?? '').split('x').map(Number);
  return {
    width: Number.isFinite(width) ? width : null,
    height: Number.isFinite(height) ? height : null,
    bandwidth: Number(attrs.BANDWIDTH) || null,
    averageBandwidth: Number(attrs['AVERAGE-BANDWIDTH']) || null,
    codecs: attrs.CODECS ?? null,
    frameRate: attrs['FRAME-RATE'] ? Number(attrs['FRAME-RATE']) : null,
  };
}

export function parseMaster(text, baseUrl) {
  const audio = [];
  const subtitles = [];
  const variants = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line.startsWith('#EXT-X-MEDIA:')) {
      const attrs = parseAttributes(line.slice('#EXT-X-MEDIA:'.length));
      if (!attrs.URI) continue;
      const entry = {
        name: attrs.NAME || attrs.LANGUAGE || 'Unnamed',
        lang: attrs.LANGUAGE || '',
        default: attrs.DEFAULT === 'YES',
        autoselect: attrs.AUTOSELECT === 'YES',
        forced: attrs.FORCED === 'YES',
        channels: attrs.CHANNELS || null,
        group: attrs['GROUP-ID'] || null,
        url: new URL(attrs.URI, baseUrl).href,
      };
      if (attrs.TYPE === 'AUDIO') audio.push(entry);
      else if (attrs.TYPE === 'SUBTITLES') subtitles.push(entry);
    } else if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const attrs = parseAttributes(line.slice('#EXT-X-STREAM-INF:'.length));
      let uri = '';
      for (let j = i + 1; j < lines.length; j += 1) {
        const next = lines[j].trim();
        if (next && !next.startsWith('#')) {
          uri = next;
          break;
        }
      }
      if (uri) variants.push({ ...variantEntry(attrs), url: new URL(uri, baseUrl).href });
    }
  }
  return { audio, subtitles, variants };
}

export async function rewriteMaster(text, baseUrl, makeUrl) {
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.startsWith('#EXT-X-MEDIA:')) {
      const uri = parseAttributes(trimmed.slice('#EXT-X-MEDIA:'.length)).URI;
      out.push(
        uri
          ? line.replace(/URI="[^"]*"/, `URI="${await makeUrl(new URL(uri, baseUrl).href)}"`)
          : line,
      );
    } else if (trimmed.startsWith('#EXT-X-STREAM-INF:')) {
      out.push(line);
      for (let j = i + 1; j < lines.length; j += 1) {
        const next = lines[j].trim();
        if (next && !next.startsWith('#')) {
          out.push(await makeUrl(new URL(next, baseUrl).href));
          i = j;
          break;
        }
      }
    } else {
      out.push(line);
    }
  }
  return out.join('\n');
}

export async function rewriteMedia(text, baseUrl, makeUrl) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push(line);
    } else if (trimmed.startsWith('#EXT-X-MAP:')) {
      const uri = parseAttributes(trimmed.slice('#EXT-X-MAP:'.length)).URI;
      out.push(
        uri
          ? line.replace(/URI="[^"]*"/, `URI="${await makeUrl(new URL(uri, baseUrl).href)}"`)
          : line,
      );
    } else if (trimmed.startsWith('#')) {
      out.push(line);
    } else {
      out.push(await makeUrl(new URL(trimmed, baseUrl).href));
    }
  }
  return out.join('\n');
}

export function isMasterPlaylist(text) {
  return /#EXT-X-STREAM-INF:|#EXT-X-MEDIA:/.test(text);
}

function isPrivateIpv4Host(host) {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

export function isSafeMediaUrl(input) {
  let url = input;
  if (!(url instanceof URL)) {
    try {
      url = new URL(String(input));
    } catch {
      return false;
    }
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  if (url.port && url.port !== '443') return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false;
  if (host.endsWith('.internal') || host.endsWith('.home.arpa')) return false;
  if (host.includes(':') && (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80'))) {
    return false;
  }
  if (isPrivateIpv4Host(host)) return false;
  return true;
}

export function parseManifest(text, baseUrl) {
  const source = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = source.split('\n').map((line) => line.trim());
  const first = lines.find((line) => line.length > 0);
  if (!first || !first.startsWith('#EXTM3U')) {
    throw Object.assign(new Error('The playback source did not return an HLS manifest.'), { status: 404, code: 'NO_HLS_SOURCE' });
  }

  const parsed = parseMaster(source, baseUrl);
  const variants = parsed.variants.filter((v) => isSafeMediaUrl(v.url)).map((v) => ({
    url: v.url,
    ...(v.width && v.height ? { resolution: `${v.width}x${v.height}` } : {}),
    ...(v.bandwidth ? { bandwidth: v.bandwidth } : {}),
    ...(v.codecs ? { codecs: v.codecs } : {}),
  }));
  const subtitles = parsed.subtitles.filter((t) => isSafeMediaUrl(t.url));
  const audio = parsed.audio.filter((t) => isSafeMediaUrl(t.url));

  if (variants.length > 0) {
    return { type: 'master', variants, subtitles, audio };
  }

  const isMedia = lines.some(
    (line) =>
      line.startsWith('#EXTINF:') ||
      line.startsWith('#EXT-X-TARGETDURATION:') ||
      line.startsWith('#EXT-X-MEDIA-SEQUENCE:'),
  );
  if (isMedia) return { type: 'media', variants: [], subtitles: [], audio: [] };

  throw Object.assign(new Error('The playback source is not a usable HLS playlist.'), { status: 404, code: 'NO_HLS_SOURCE' });
}
