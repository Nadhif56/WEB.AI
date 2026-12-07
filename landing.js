const site = window.AIGEN_SITE;
const featureGrid = document.getElementById('featureGrid');
const postGrid = document.getElementById('postGrid');
const navToggle = document.getElementById('navToggle');
const primaryNav = document.getElementById('primaryNav');
const postsStatus = document.getElementById('postsStatus');

const featureIcons = {
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/>',
  write: '<path d="M12 20h9"/><path d="m16.5 3.5 4 4L9 19l-5 1 1-5L16.5 3.5Z"/><path d="m14.5 5.5 4 4"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>'
};

function createFeature(feature) {
  const article = document.createElement('article');
  article.className = 'feature-card';
  const top = document.createElement('div');
  top.className = 'feature-top';
  const number = document.createElement('span');
  number.textContent = feature.number;
  const icon = document.createElement('span');
  icon.className = 'feature-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${featureIcons[feature.icon] || featureIcons.spark}</svg>`;
  top.append(number, icon);
  const title = document.createElement('h3');
  title.textContent = feature.title;
  const description = document.createElement('p');
  description.textContent = feature.description;
  article.append(top, title, description);
  return article;
}

function createPost(post) {
  const article = document.createElement('article');
  article.className = 'post-card';
  const image = document.createElement('img');
  image.className = 'post-image';
  image.src = post.image;
  image.alt = post.alt;
  image.width = 1200;
  image.height = 750;
  image.loading = 'lazy';
  const content = document.createElement('div');
  content.className = 'post-content';
  const category = document.createElement('p');
  category.className = 'post-category';
  category.textContent = post.category;
  const title = document.createElement('h3');
  title.textContent = post.title;
  const description = document.createElement('p');
  description.textContent = post.description;
  content.append(category, title, description);
  article.append(image, content);
  return article;
}

if (site) {
  document.title = site.title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', site.description);
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', site.title);
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', site.description);
  const copy = {
    ...site.copy,
    startAction: site.startAction,
    aboutDescription: site.about.description,
    brandName: site.name
  };
  document.querySelectorAll('[data-copy]').forEach((element) => {
    const value = copy[element.dataset.copy];
    if (typeof value === 'string') element.textContent = value;
  });
  document.querySelectorAll('[data-copy-alt]').forEach((element) => {
    const value = site.hero[element.dataset.copyAlt];
    if (typeof value === 'string') element.alt = value;
  });
  featureGrid.replaceChildren(...site.features.map(createFeature));
  postGrid.replaceChildren(...site.posts.map(createPost));
  document.getElementById('currentYear').textContent = String(new Date().getFullYear());

  const navigationLinks = site.navigation.map((item) => {
    const link = document.createElement('a');
    link.href = item.href;
    link.textContent = item.label;
    return link;
  });
  const loginLink = document.createElement('a');
  loginLink.className = 'nav-login';
  loginLink.href = '/login';
  loginLink.append(document.createTextNode(site.loginAction));
  const arrow = document.createElement('span');
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '↗';
  loginLink.appendChild(arrow);
  primaryNav.replaceChildren(...navigationLinks, loginLink);
  navToggle.setAttribute('aria-label', site.copy.navOpen);

  fetch('/api/news', { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw new Error('Layanan berita belum terhubung.');
      return response.json();
    })
    .then(({ news }) => {
      if (!Array.isArray(news)) throw new Error('Respons berita tidak valid.');
      if (!news.length) {
        const empty = document.createElement('p');
        empty.className = 'posts-empty';
        empty.textContent = 'Belum ada artikel yang dipublikasikan.';
        postGrid.replaceChildren(empty);
        postsStatus.hidden = true;
        return;
      }
      postGrid.replaceChildren(...news.map((item) => createPost({
        category: 'BERITA AI-GEN',
        title: item.title,
        description: item.excerpt,
        image: item.thumbnail_path || '/public/images/ideas.svg',
        alt: item.thumbnail_path ? `Thumbnail berita: ${item.title}` : `Ilustrasi untuk ${item.title}`
      })));
      postsStatus.hidden = true;
    })
    .catch(() => {
      postsStatus.textContent = 'Artikel contoh ditampilkan sementara; berita dari database belum tersedia.';
      postsStatus.hidden = false;
    });
}

navToggle.addEventListener('click', () => {
  const isExpanded = navToggle.getAttribute('aria-expanded') === 'true';
  navToggle.setAttribute('aria-expanded', String(!isExpanded));
  navToggle.setAttribute('aria-label', isExpanded ? site.copy.navOpen : site.copy.navClose);
  primaryNav.classList.toggle('is-open', !isExpanded);
});

primaryNav.addEventListener('click', (event) => {
  if (!event.target.closest('a')) return;
  navToggle.setAttribute('aria-expanded', 'false');
  navToggle.setAttribute('aria-label', 'Buka menu navigasi');
  primaryNav.classList.remove('is-open');
});
