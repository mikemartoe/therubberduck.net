function decode(text) {
  return String(text || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function tag(block, name) {
  const re = new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>', 'i');
  const m = block.match(re);
  return m ? decode(m[1]) : '';
}

export function parseFeed(xml) {
  const items = [];
  const re = /<item\b[\s\S]*?<\/item>/gi;
  let m;
  while ((m = re.exec(String(xml || '')))) {
    const block = m[0];
    const title = tag(block, 'title');
    const link = tag(block, 'link');
    const guid = tag(block, 'guid') || link;
    const pubDate = tag(block, 'pubDate');
    const description = tag(block, 'description');
    if (!title || !link || !guid) continue;
    const published = Date.parse(pubDate);
    items.push({
      title,
      link,
      guid,
      pubDate,
      published: Number.isFinite(published) ? published : 0,
      description
    });
  }
  items.sort((a, b) => b.published - a.published);
  return items;
}

export async function readFeed(env) {
  const url = env.FEED_URL || 'https://therubberduck.net/newsroom/feed.xml';
  const res = await fetch(url, { cf: { cacheTtl: 120 } });
  if (!res.ok) throw new Error('feed_fetch_failed');
  return parseFeed(await res.text());
}

export function newItems(items, deliveredGuids) {
  const seen = deliveredGuids instanceof Set ? deliveredGuids : new Set(deliveredGuids || []);
  return items.filter((item) => item.guid && !seen.has(item.guid));
}

export async function readGttfTracker(env) {
  const url = env.GTTF_DATA_URL || 'https://therubberduck.net/gttf/data.json';
  const res = await fetch(url, { cf: { cacheTtl: 120 } });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data || typeof data !== 'object') return null;
  const updated = (data.meta && data.meta.updated_at) || data.updated_at || '';
  if (!updated) return null;
  const site = env.SITE || 'https://therubberduck.net';
  return {
    title: 'GTTF tracker update',
    link: site + '/gttf/',
    guid: 'gttf-tracker-' + updated,
    pubDate: updated,
    published: Date.parse(updated) || 0,
    description: 'The free GTTF tracker at therubberduck.net/gttf/ has new source-map data. The tracker stays free for everyone.'
  };
}
