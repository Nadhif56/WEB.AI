(function () {
  // Mobile Menu Toggle
  const mobileBtn = document.getElementById('mobile-menu-btn');
  const mobileMenu = document.getElementById('mobile-menu');
  if (mobileBtn && mobileMenu) {
    mobileBtn.addEventListener('click', () => {
      const isHidden = mobileMenu.classList.contains('hidden');
      mobileMenu.classList.toggle('hidden');
      mobileBtn.setAttribute('aria-expanded', String(isHidden));
    });
    mobileMenu.querySelectorAll('a, button').forEach((item) => {
      item.addEventListener('click', () => {
        mobileMenu.classList.add('hidden');
        mobileBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // Interactive Card Glow Tracking
  function bindCardGlow(root = document) {
    root.querySelectorAll('.cosmic-card').forEach((card) => {
      if (card.dataset.glowBound === '1') return;
      card.dataset.glowBound = '1';
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
        card.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
      }, { passive: true });
    });
  }
  bindCardGlow();

  // Scroll Reveal Observer
  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const revealObserver = !prefersReducedMotion && 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12 })
    : null;

  function observeReveals(root = document) {
    root.querySelectorAll('.reveal-item').forEach((el) => {
      if (revealObserver) {
        revealObserver.observe(el);
      } else {
        el.classList.add('is-visible');
      }
    });
  }
  observeReveals();

  // Dynamic News / Kabar Section
  const postGrid = document.getElementById('postGrid');
  const postsStatus = document.getElementById('postsStatus');
  const currentYear = document.getElementById('currentYear');
  if (currentYear) currentYear.textContent = String(new Date().getFullYear());

  function createNewsCard(item) {
    const article = document.createElement('article');
    article.className = 'cosmic-card reveal-item h-full flex flex-col rounded-lg border cosmic-hairline bg-surface-container/55 backdrop-blur-md overflow-hidden hover:border-primary hover:bg-surface-container-high/70';

    const imgWrap = document.createElement('div');
    imgWrap.className = 'aspect-[16/10] w-full overflow-hidden bg-surface-container-low border-b cosmic-hairline';
    const img = document.createElement('img');
    img.src = item.image;
    img.alt = item.alt;
    img.loading = 'lazy';
    img.className = 'w-full h-full object-cover opacity-90';
    imgWrap.appendChild(img);

    const content = document.createElement('div');
    content.className = 'p-gutter-lg flex flex-col gap-gutter-sm flex-1';
    const cat = document.createElement('span');
    cat.className = 'font-mono text-label-sm uppercase text-primary';
    cat.textContent = item.category;
    const title = document.createElement('h3');
    title.className = 'font-title text-title-lg text-on-surface';
    title.textContent = item.title;
    const desc = document.createElement('p');
    desc.className = 'font-body text-body-md text-on-surface-variant text-pretty';
    desc.textContent = item.description;
    content.append(cat, title, desc);

    article.append(imgWrap, content);
    return article;
  }

  if (postGrid) {
    const fallbackPosts = window.AIGEN_SITE?.posts || [];
    if (fallbackPosts.length) {
      postGrid.replaceChildren(...fallbackPosts.map(createNewsCard));
      bindCardGlow(postGrid);
      observeReveals(postGrid);
    }

    fetch('/api/news', { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Layanan berita belum terhubung.');
        return response.json();
      })
      .then(({ news }) => {
        if (!Array.isArray(news) || !news.length) return;
        postGrid.replaceChildren(...news.map((item) => createNewsCard({
          category: 'BERITA AI-GEN',
          title: item.title,
          description: item.excerpt,
          image: item.thumbnail_path || '/public/images/ideas.svg',
          alt: item.thumbnail_path ? `Thumbnail berita: ${item.title}` : `Ilustrasi untuk ${item.title}`
        })));
        if (postsStatus) postsStatus.hidden = true;
        bindCardGlow(postGrid);
        observeReveals(postGrid);
      })
      .catch(() => {
        // Keep fallback posts silently
      });
  }

  // Interactive Single Centered Spiral Galaxy & Starfield Engine
  const canvas = document.getElementById('galaxy-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let dpr = 1;

  const state = {
    yaw: 0.25,
    targetYaw: 0.25,
    pitch: 0.48,
    targetPitch: 0.48,
    pointerX: 0,
    pointerY: 0,
    scrollProgress: 0,
    isDragging: false,
    lastDragX: 0,
    lastDragY: 0,
  };

  const GALAXY_COUNT = 1500;
  const STARFIELD_COUNT = 550;
  const galaxyParticles = [];
  const starfield = [];

  const arms = 4;
  for (let i = 0; i < GALAXY_COUNT; i++) {
    const radius = Math.pow(Math.random(), 1.25);
    const armIndex = i % arms;
    const armAngle = (armIndex / arms) * Math.PI * 2;
    const spin = radius * 5.2;
    const scatter = (Math.random() - 0.5) * (0.34 + radius * 0.68);
    const angle = armAngle + spin + scatter;
    const isEmerald = Math.random() < 0.38;
    const isBrightStar = Math.random() < 0.16;
    const isCore = radius < 0.16;

    galaxyParticles.push({
      r: radius,
      angle,
      yOffset: (Math.random() - 0.5) * 0.13 * (1 - radius * 0.45),
      size: isCore ? 1.5 + Math.random() * 1.5 : isBrightStar ? 1.15 + Math.random() * 1.3 : 0.65 + Math.random() * 1.2,
      alpha: isCore ? 0.82 + Math.random() * 0.18 : isBrightStar ? 0.68 + Math.random() * 0.32 : 0.3 + (1 - radius) * 0.6,
      color: isCore || isBrightStar ? '244, 247, 251' : isEmerald ? '52, 211, 153' : '154, 166, 184',
    });
  }

  for (let i = 0; i < STARFIELD_COUNT; i++) {
    const isEmeraldTint = Math.random() < 0.18;
    starfield.push({
      x: Math.random(),
      y: Math.random(),
      z: 0.2 + Math.random() * 0.85,
      size: 0.65 + Math.random() * 1.4,
      alpha: 0.22 + Math.random() * 0.65,
      twinkleOffset: Math.random() * Math.PI * 2,
      color: isEmeraldTint ? '52, 211, 153' : '244, 247, 251',
    });
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener('resize', resize, { passive: true });
  resize();

  window.addEventListener('pointermove', (e) => {
    const vw = Math.max(window.innerWidth, 1);
    const vh = Math.max(window.innerHeight, 1);
    state.pointerX = (e.clientX / vw) * 2 - 1;
    state.pointerY = (e.clientY / vh) * 2 - 1;

    if (state.isDragging) {
      const dx = e.clientX - state.lastDragX;
      const dy = e.clientY - state.lastDragY;
      state.targetYaw += dx * 0.0055;
      state.targetPitch = Math.max(0.2, Math.min(1.15, state.targetPitch + dy * 0.004));
      state.lastDragX = e.clientX;
      state.lastDragY = e.clientY;
    }
  }, { passive: true });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    state.isDragging = true;
    state.lastDragX = e.clientX;
    state.lastDragY = e.clientY;
  }, { passive: true });

  window.addEventListener('pointerup', () => {
    state.isDragging = false;
  }, { passive: true });

  window.addEventListener('scroll', () => {
    const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    state.scrollProgress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
  }, { passive: true });

  function drawSpiralGalaxy(cx, cy, maxRadius, yaw, pitch, intensity) {
    const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxRadius * 0.72);
    coreGrad.addColorStop(0, `rgba(46, 204, 143, ${(0.24 * intensity).toFixed(3)})`);
    coreGrad.addColorStop(0.36, `rgba(52, 211, 153, ${(0.1 * intensity).toFixed(3)})`);
    coreGrad.addColorStop(0.72, `rgba(17, 25, 43, ${(0.06 * intensity).toFixed(3)})`);
    coreGrad.addColorStop(1, 'rgba(4, 7, 14, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, maxRadius * 0.72, 0, Math.PI * 2);
    ctx.fill();

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const tiltSin = Math.sin(pitch);
    const tiltCos = Math.cos(pitch);

    for (let i = 0; i < galaxyParticles.length; i++) {
      const p = galaxyParticles[i];
      const dist = p.r * maxRadius;
      const px = Math.cos(p.angle) * dist;
      const pz = Math.sin(p.angle) * dist;
      const py = p.yOffset * maxRadius;

      const rx = px * cosY - pz * sinY;
      const rz = px * sinY + pz * cosY;
      const ty = py * tiltCos - rz * tiltSin;
      const tz = py * tiltSin + rz * tiltCos;

      const depth = 900 / (900 + tz);
      const screenX = cx + rx * depth;
      const screenY = cy + ty * depth;
      const size = Math.max(0.55, p.size * depth);
      const alpha = Math.min(1, p.alpha * intensity * (0.68 + 0.32 * depth));

      ctx.fillStyle = `rgba(${p.color}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(screenX, screenY, size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  let frame = 0;
  function render() {
    frame += 1;
    if (!prefersReducedMotion) state.targetYaw += 0.0016;

    const desiredYaw = state.targetYaw + state.pointerX * 0.25 + state.scrollProgress * 0.9;
    const desiredPitch = state.targetPitch + state.pointerY * 0.14 + Math.sin(state.scrollProgress * Math.PI) * 0.14;
    state.yaw += (desiredYaw - state.yaw) * 0.06;
    state.pitch += (desiredPitch - state.pitch) * 0.06;

    ctx.clearRect(0, 0, width, height);

    const scrollShiftY = state.scrollProgress * 180;
    for (let i = 0; i < starfield.length; i++) {
      const s = starfield[i];
      const sx = ((s.x * width) + state.pointerX * 16 * s.z + width) % width;
      const sy = ((s.y * height) - scrollShiftY * s.z + state.pointerY * 10 * s.z + height * 2) % height;
      const twinkle = prefersReducedMotion ? 1 : 0.7 + 0.3 * Math.sin(frame * 0.024 + s.twinkleOffset);
      ctx.fillStyle = `rgba(${s.color}, ${(s.alpha * twinkle).toFixed(3)})`;
      ctx.fillRect(sx, sy, s.size, s.size);
    }

    // Single centered spiral galaxy positioned cleanly behind the hero section and always unclipped
    const maxRadius = Math.min(width * 0.28, height * 0.3, 275);
    const minSafeX = maxRadius + 24;
    const maxSafeX = Math.max(minSafeX, width - maxRadius - 24);
    const galaxyX = Math.max(minSafeX, Math.min(maxSafeX, width * 0.5 + state.pointerX * 16));

    const verticalMargin = maxRadius * 0.72 + 76;
    const minSafeY = verticalMargin;
    const maxSafeY = Math.max(minSafeY, height - maxRadius * 0.72 - 24);
    const baseCy = Math.max(height * 0.42, minSafeY);
    const galaxyY = Math.max(minSafeY, Math.min(maxSafeY, baseCy - state.scrollProgress * 28 + state.pointerY * 10));

    drawSpiralGalaxy(
      galaxyX,
      galaxyY,
      maxRadius,
      state.yaw,
      state.pitch,
      1.0
    );

    if (!prefersReducedMotion) {
      requestAnimationFrame(render);
    }
  }

  render();
})();
