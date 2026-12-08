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
