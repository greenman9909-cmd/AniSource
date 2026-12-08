
const BASE = 'https://manga18.me';

async function search(query) {
  const res = await fetch(`${BASE}/search/?s=${encodeURIComponent(query)}&post_type=wp-manga`, {
    headers: {
      'origin': 'https://manga18.me',
      'referer': 'https://manga18.me/',
      'user-agent': 'Mozilla/5.0'
    }
  });
  const html = await res.text();
  // Simple HTML parsing for manga listings
  const titles = [];
  const regex = /<h2 class="entry-title"><a href="([^"]+)"[^>]*>([^<]+)<\/a><\/h2>/g;
  let match;
  while ((match = regex.exec(html)) !== null) {
    titles.push({
      id: match[1],
      title: match[2].replace(/&[a-z]+;|&#[0-9]+;/g, ''),
    });
  }
  return titles;
}

async function listGenres() {
  return [{ name: 'All', slug: '' }];
}

async function fetchTitle(id) {
  const res = await fetch(`${BASE}${id}`, {
    headers: {
      'origin': 'https://manga18.me',
      'referer': 'https://manga18.me/',
      'user-agent': 'Mozilla/5.0'
    }
  });
  const html = await res.text();

  // Extract title
  const titleRegex = /<h1 class="manga-title"[^>]*>([^<]+)<\/h1>/;
  const titleMatch = titleRegex.exec(html);
  const title = titleMatch ? titleMatch[1].replace(/&[a-z]+;|&#[0-9]+;/g, '') : 'Unknown';

  // Extract poster
  const posterRegex = /<img[^>]*src="([^"]+cover[^"]*)"/;
  const posterMatch = posterRegex.exec(html);
  const poster = posterMatch ? posterMatch[1] : null;

  // Extract tags/categories
  const tagRegex = /<a rel="category tag"[^>]*>([^<]+)<\/a>/g;
  const tags = [];
  let tagMatch;
  while ((tagMatch = tagRegex.exec(html)) !== null) {
    tags.push(tagMatch[1]);
  }

  // Extract chapters (latest first)
  const chapterRegex = /<a href="([^"]+)"[^>]*>Chapter ([0-9]+(?:\\.[0-9]+)?)<\/a>/g;
  const chapters = [];
  let chapterMatch;
  const chapterSet = new Set();
  while ((chapterMatch = chapterRegex.exec(html)) !== null) {
    const chapterUrl = chapterMatch[1];
    const chapterNum = parseFloat(chapterMatch[2]);
    if (!chapterSet.has(chapterUrl)) {
      chapterSet.add(chapterUrl);
      chapters.push({
        id: chapterUrl,
        number: chapterNum,
        title: `Chapter ${chapterNum}`,
      });
    }
  }
  // Sort chapters descending (latest first)
  chapters.sort((a, b) => b.number - a.number);

  return {
    id,
    title,
    poster,
    tags,
    chapters,
  };
}

async function fetchChapters(titleId) {
  const title = await fetchTitle(titleId);
  return title.chapters;
}

async function fetchChapterContent(chapterId) {
  const res = await fetch(chapterId, {
    headers: {
      'origin': 'https://manga18.me',
      'referer': 'https://manga18.me/',
      'user-agent': 'Mozilla/5.0'
    }
  });
  const html = await res.text();

  // Extract page images
  const pageRegex = /<img[^>]*src="([^"]+\\.(?:jpg|png|webp))"[^>]*>/g;
  const pages = [];
  let pageMatch;
  while ((pageMatch = pageRegex.exec(html)) !== null) {
    pages.push(pageMatch[1]);
  }

  return {
    chapterId: chapterId,
    pages,
    title: 'Manga Chapter',
  };
}

export { search, listGenres, fetchTitle, fetchChapters, fetchChapterContent };