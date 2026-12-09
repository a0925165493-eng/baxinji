// 八辛吉官網：把 data/*.json（後台改的內容）套進 src/template.html，輸出到 dist/
// Netlify 每次儲存後會自動執行：node build.js
const fs = require('fs'), path = require('path');
const R = f => JSON.parse(fs.readFileSync(path.join(__dirname, 'data', f + '.json'), 'utf8'));
const shop = R('shop'), hours = R('hours'), notice = R('notice'), featured = R('featured'),
      videos = R('videos'), menu = R('menu'), levels = R('levels'), faq = R('faq');
// 網站正式網址（換主機時改這裡，或在主機設定環境變數 SITE_URL）
const U = (process.env.SITE_URL || 'https://baxinji.pages.dev/').replace(/\/?$/, '/');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const img = p => !p ? '' : (/^https?:|^data:/.test(p) ? p : p.replace(/^\/+/, ''));

// ---- 營業時間 ----
const DAYKEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const norm = v => String(v || '').replace(/，|、/g, ',').replace(/\s/g, '').replace(/[–—~～]/g, '-');
const H = {}; DAYKEYS.forEach((k, i) => { const v = norm(hours[k]); H[i] = (!v || /公休|休息/.test(v)) ? null : v; });

// ---- 給網頁程式用的資料 ----
const SHOP = { ...shop, hours: H, points: (shop.points || []).filter(Boolean) };
const card = x => ({ tag: x.tag || '', name: x.name, desc: x.desc || '', price: String(x.price || ''), spice: x.spicy ? 1 : 0, img: img(x.img) });
const SIGNATURE = (featured.signature || []).map(card), NOODLES = (featured.noodles || []).map(card);
// 有填「排序」的照數字排在前面，沒填的照後台清單順序排在後面
const VIDEOS = (videos.list || []).filter(v => v.id)
  .map((v, i) => ({ v, i, o: Number.isFinite(+v.order) && String(v.order ?? '').trim() !== '' ? +v.order : Infinity }))
  .sort((a, b) => a.o - b.o || a.i - b.i)
  .map(({ v }) => ({ id: String(v.id).trim(), title: v.title || '', desc: v.desc || '', cover: img(v.cover), src: '', poster: '' }));
// 影片連結：支援 TikTok（編號、完整網址、短網址 vt.tiktok.com）、YouTube（Shorts、一般影片、youtu.be）、Instagram（貼文、Reels）
function youtubeId(raw) {
  const m = raw.match(/(?:youtube\.com\/(?:shorts\/|embed\/|live\/|watch\?(?:.*&)?v=)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : '';
}
function instagramId(raw) {
  if (/instagram\.com\/share\//.test(raw)) return null; // 分享短連結（/share/…）不是影片編號，改成點擊開啟
  const m = raw.match(/instagram\.com\/(?:[\w.]+\/)?(p|reels?|tv)\/([\w-]+)/);
  return m ? { kind: m[1] === 'p' ? 'p' : m[1] === 'tv' ? 'tv' : 'reel', code: m[2] } : null;
}
async function tiktokId(raw) {
  const m = raw.match(/video\/(\d{15,})/) || raw.match(/^(\d{15,})$/);
  if (m) return m[1];
  if (/^https?:\/\//.test(raw)) {
    try { const r = await fetch(raw, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0' } }); const u = r.url + ' ' + (await r.text()).slice(0, 200000); const k = u.match(/video\/(\d{15,})/); if (k) return k[1]; } catch (e) { }
  }
  return '';
}
async function resolveVideo(v) {
  const raw = v.id;
  const yt = youtubeId(raw);
  if (yt) return { ...v, p: 'yt', id: yt, url: 'https://www.youtube.com/shorts/' + yt, cover: v.cover || `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` };
  const ig = instagramId(raw);
  if (ig) return { ...v, p: 'ig', id: ig.code, kind: ig.kind, url: `https://www.instagram.com/${ig.kind}/${ig.code}/`, cover: v.cover || 'img/logo.png' };
  if (/instagram\.com/.test(raw)) { console.warn('⚠ 看不懂的 IG 連結，改成點擊開啟原連結：', raw); return { ...v, p: 'link', id: '', url: raw, cover: v.cover || 'img/logo.png' }; }
  const tt = await tiktokId(raw);
  if (tt) return { ...v, p: 'tt', id: tt, url: (shop.tiktok ? String(shop.tiktok).replace(/\/?$/, '') : 'https://www.tiktok.com/@98vip888') + '/video/' + tt };
  // 短網址換不到編號（TikTok 擋自動連線）：照樣顯示，按播放直接開原連結
  if (/^https?:\/\//.test(raw)) { console.warn('⚠ 換不到影片編號，改成點擊開啟原連結：', raw); return { ...v, p: 'link', id: '', url: raw }; }
  console.warn('⚠ 看不懂的影片連結，這支先不顯示：', raw); return null;
}
(async () => {
for (let i = 0; i < VIDEOS.length; i++) VIDEOS[i] = await resolveVideo(VIDEOS[i]);
for (let i = VIDEOS.length - 1; i >= 0; i--) if (!VIDEOS[i]) VIDEOS.splice(i, 1);
const MENU = {}; (menu.categories || []).forEach(c => {
  MENU[c.name] = { ...(c.note ? { note: c.note } : {}), items: (c.items || []).map(i => ({ n: i.name, ...(i.detail ? { d: i.detail } : {}), p: String(i.price || ''), ...(i.spicy ? { hot: 1 } : {}) })) };
});
const LEVELS = levels.list || [];
const FAQ = (faq.list || []).map(x => [x.q, x.a]);
const J = o => JSON.stringify(o, null, 1).replace(/</g, '\\u003c');
const DATA = `/* 這段由 build.js 從 data/ 自動產生，請到後台修改，不要直接改這裡 */
const SHOP = ${J(SHOP)};
const SIGNATURE = ${J(SIGNATURE)};
const NOODLES = ${J(NOODLES)};
const VIDEOS = ${J(VIDEOS)};
const MENU = ${J(MENU)};
const LEVELS = ${J(LEVELS)};
const FAQ = ${J(FAQ)};
`;

// ---- 給 Google 看的結構化資料 ----
const DAYNAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ohs = [];
for (let i = 0; i < 7; i++) if (H[i]) H[i].split(',').forEach(r => { const [o, c] = r.split('-'); if (o && c) ohs.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAYNAME[i], opens: o, closes: c }); });
const tel = '+886-' + String(shop.phone || '').replace(/^0/, '').replace(/\s/g, '');
const allPrices = Object.values(MENU).flatMap(c => c.items.map(i => +i.p)).filter(Boolean);
const rest = {
  '@context': 'https://schema.org', '@type': 'Restaurant', '@id': U + '#restaurant',
  name: shop.name + (shop.branch ? '｜' + shop.branch : ''), alternateName: '八辛吉',
  description: '台南永康八辛吉手作麻辣，八種辛香料熬製手作麻辣湯頭，招牌鴨血、臭豆腐、讚岐烏龍麵。提供多種辣度與不辣選擇，歡迎內用、外帶及外送。',
  url: U, image: [U + 'og-image.jpg', U + 'img/storefront.jpg', U + 'img/hero.jpg'], logo: U + 'img/logo.png', telephone: tel,
  address: { '@type': 'PostalAddress', streetAddress: String(shop.address || '').replace(/^.*?區/, ''), addressLocality: (String(shop.address).match(/[^市]+區/) || [''])[0], addressRegion: (String(shop.address).match(/^..市/) || ['臺南市'])[0], postalCode: '710', addressCountry: 'TW' },
  geo: { '@type': 'GeoCoordinates', latitude: 23.0257796, longitude: 120.2596072 },
  servesCuisine: ['麻辣燙', '麻辣鍋', '麻辣鴨血', '臭豆腐', '讚岐烏龍麵'],
  priceRange: 'NT$100–200', paymentAccepted: '現金', currenciesAccepted: 'TWD', acceptsReservations: false,
  openingHoursSpecification: ohs,
  hasMenu: { '@type': 'Menu', name: '八辛吉菜單', hasMenuSection: Object.entries(MENU).map(([k, c]) => ({ '@type': 'MenuSection', name: k, hasMenuItem: c.items.filter(i => i.p).map(i => ({ '@type': 'MenuItem', name: i.n, ...(i.d ? { description: i.d } : {}), offers: { '@type': 'Offer', price: i.p, priceCurrency: 'TWD' } })) })) },
  sameAs: [shop.facebook, shop.instagram, shop.tiktok, shop.youtube, shop.lineUrl].filter(Boolean),
};
const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
const web = { '@context': 'https://schema.org', '@type': 'WebSite', name: shop.name + '官方網站', alternateName: ['八辛吉官網', shop.name], url: U, inLanguage: 'zh-Hant-TW' };
const JSONLD = [rest, faqLd, web].map(o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n');

// ---- 預先寫進網頁的文字（讓 Google 不用跑程式也看得到）----
const first = Object.values(MENU)[0] || { items: [] };
const MENU_STATIC = first.items.map(i => `<div class="mitem"><span class="n">${esc(i.n)}${i.d ? ` <small class="hint">（${esc(i.d)}）</small>` : ''}</span><span class="dots"></span><span class="p">${i.p ? '$' + esc(i.p) : ''}</span></div>`).join('');
const FAQ_STATIC = FAQ.map(([q, a]) => `<details class="faq"><summary>${esc(q)}</summary><div>${esc(a)}</div></details>`).join('');
const NOTICE = notice.show && (notice.title || notice.text) ? `<section class="notice" id="notice" role="status" aria-label="店家公告"><div class="wrap"><div class="nic" aria-hidden="true">📢</div><div><span class="nk">店家公告</span>${notice.title ? `<h2>${esc(notice.title)}</h2>` : ''}${notice.text ? `<p>${esc(notice.text)}</p>` : ''}${notice.link ? `<a class="nbtn" href="${esc(notice.link)}" target="_blank" rel="noopener">看詳情 →</a>` : ''}</div></div></section>` : '';
const up = String(menu.updated || '').slice(0, 10).replace(/-/g, '/');

let html = fs.readFileSync(path.join(__dirname, 'src', 'template.html'), 'utf8');
const put = (k, v) => { if (!html.includes(k)) throw new Error('template 缺少 ' + k); html = html.split(k).join(v); };
put('/*__DATA__*/', DATA); put('{{JSONLD}}', JSONLD); put('{{MENU_STATIC}}', MENU_STATIC); put('{{FAQ_STATIC}}', FAQ_STATIC); put('{{NOTICE}}', NOTICE); put('{{UPDATED}}', up); put('{{SITE}}', U);
// 網頁上預先填好的店家文字
['name', 'headerName', 'branch', 'slogan', 'intro', 'address', 'phone', 'parking'].forEach(k => {
  html = html.replace(new RegExp(`(data-c="${k}"[^>]*>)[^<]*(<)`, 'g'), (m, a, b) => a + esc(shop[k] || '') + b);
});

// 社群、地圖、電話連結也預先寫好（不用等程式跑完，搜尋引擎與慢速手機都看得到真的連結）
const mapUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((shop.name + ' ' + shop.address).trim());
const telHref = shop.phone ? 'tel:' + String(shop.phone).replace(/[^\d+]/g, '') : '';
[['sfIg', shop.instagram], ['sfFb', shop.facebook], ['sfTt', shop.tiktok], ['igNote', shop.instagram], ['fbNote', shop.facebook], ['ttMore', shop.tiktok],
 ['mapLink', mapUrl], ['mapBtn', mapUrl], ['ibAddr', mapUrl], ['mbMap', mapUrl], ['ibTel', telHref], ['mbCall', telHref]].forEach(([id, u]) => {
  if (u) html = html.replace(new RegExp(`(id="${id}"[^>]*?href=")[^"]*(")`), (m, a, b) => a + esc(u) + b);
});
const socLis = [['Instagram', shop.instagram], ['Facebook', shop.facebook], ['TikTok', shop.tiktok]].filter(x => x[1])
  .map(([n, u]) => `<li class="soc"><a href="${esc(u)}" target="_blank" rel="noopener">${n} ↗</a></li>`).join('');
html = html.replace('<button class="lnk" type="button" data-line>LINE</button></li></ul>', m => m.replace('</ul>', socLis + '</ul>'));

// ---- 輸出 ----
const out = path.join(__dirname, 'dist');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
fs.writeFileSync(path.join(out, 'index.html'), html);
const copy = (src, dst) => { if (!fs.existsSync(src)) return; if (fs.statSync(src).isDirectory()) { fs.mkdirSync(dst, { recursive: true }); fs.readdirSync(src).forEach(f => copy(path.join(src, f), path.join(dst, f))); } else fs.copyFileSync(src, dst); };
['img', 'admin', 'og-image.jpg'].forEach(f => copy(path.join(__dirname, f), path.join(out, f)));
const cfg = path.join(out, 'admin', 'config.yml'); fs.writeFileSync(cfg, fs.readFileSync(cfg, 'utf8').split('{{SITE}}').join(U));
// Cloudflare Pages 快取設定：圖片快取 7 天（換圖後最慢 7 天內更新；檔名不同則立即生效），網頁本身每次都確認最新
fs.writeFileSync(path.join(out, '_headers'), `/img/*\n  Cache-Control: public, max-age=604800, stale-while-revalidate=86400\n/og-image.jpg\n  Cache-Control: public, max-age=604800\n/\n  Cache-Control: public, max-age=0, must-revalidate\n/admin/*\n  X-Robots-Tag: noindex\n`);
// llms.txt：給 AI 助理看的店家簡介（Markdown），內容一律從後台資料自動產生，改後台就會跟著更新
{
  const dayLine = [1, 2, 3, 4, 5, 6, 0].map(i => `- ${['週日', '週一', '週二', '週三', '週四', '週五', '週六'][i]}：${H[i] ? H[i].replace(/,/g, '、') : '公休'}`).join('\n');
  const menuMd = Object.entries(MENU).map(([k, c]) => `### ${k}\n${c.note ? c.note + '\n' : ''}\n` + c.items.map(i => `- ${i.n}${i.d ? `（${i.d}）` : ''}${i.p ? `：NT$${i.p}` : ''}${i.hot ? '（麻辣，可選辣度）' : ''}`).join('\n')).join('\n\n');
  const links = [['官方網站', U], ['菜單', U + '#menu-sec'], ['營業時間與交通', U + '#visit'], ['Google 地圖導航', mapUrl], ['LINE 官方帳號', shop.lineUrl], ['Uber Eats 外送', shop.ubereats], ['foodpanda 外送', shop.foodpanda], ['Facebook', shop.facebook], ['Instagram', shop.instagram], ['TikTok', shop.tiktok], ['YouTube', shop.youtube]]
    .filter(x => x[1]).map(([n, u]) => `- [${n}](${u})`).join('\n');
  const llms = `# ${shop.name}${shop.branch ? '（' + shop.branch + '）' : ''}

> ${shop.slogan || ''}。${shop.intro || ''}位於${shop.address}，提供內用、外帶與外送。

## 店家資訊

- 地址：${shop.address}
- 電話：${shop.phone}
- 付款：店內僅收現金
- 停車：${shop.parking || ''}

## 營業時間

${dayLine}

颱風、連假等臨時異動會公告在 Facebook、Instagram 與 LINE。

## 辣度

${LEVELS.map(l => `- ${l.name}：${l.sub || ''}`).join('\n')}

## 菜單（${up || ''} 更新，價格以店內公告為準）

${menuMd}

## 常見問題

${FAQ.map(([q, a]) => `- **${q}** ${a}`).join('\n')}

## 連結

${links}
`;
  fs.writeFileSync(path.join(out, 'llms.txt'), llms);
}
// 404 頁：沒有這個檔案時 Cloudflare 會回首頁且狀態 200，讓 Lighthouse 誤判 llms.txt／AI 資訊清單格式錯誤；有 404.html 就會正確回 404
fs.writeFileSync(path.join(out, '404.html'), `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>找不到這個頁面｜${esc(shop.name)}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fffcf7;color:#2a2420;font-family:-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;text-align:center;padding:24px}a{display:inline-block;margin-top:18px;background:#8b1a1f;color:#fff;padding:12px 26px;text-decoration:none;border-radius:2px}img{width:96px;height:96px}</style></head><body><main><img src="/img/logo.png" alt="${esc(shop.name)} Logo"><h1>找不到這個頁面</h1><p>網址可能打錯了，或頁面已經移除。</p><a href="/">回到${esc(shop.name)}首頁</a></main></body></html>`);
fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${U}sitemap.xml\n`);
const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${U}</loc><lastmod>${today}</lastmod></url>\n</urlset>\n`);
console.log('OK 網站已產生到 dist/');

})().catch(e => { console.error(e); process.exit(1); });
