/* ==========================================================================
   Yomi Ajibodu Portfolio — Live Frontend CMS Hydrator
   Fetches cms/data/site-data.json and updates the active page seamlessly
   ========================================================================== */

(function () {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function detectPage() {
    const file = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase().replace('.html', '');
    if (file === '' || file === 'index') return 'home';
    if (['portfolio', 'about', 'expertise', 'resume', 'contact'].includes(file)) return file;
    return 'other';
  }

  function starsHtml(rating) {
    const count = Math.max(1, Math.min(5, Number(rating) || 5));
    return Array.from({ length: count }, () => '<i class="bi bi-star-fill"></i>').join('');
  }

  function renderTestimonialsTrack(trackEl, items) {
    if (!trackEl || !Array.isArray(items)) return;
    const visible = items.filter(t => t.visible !== false);
    if (!visible.length) return;
    trackEl.innerHTML = visible.map(t => `
      <div class="testimonial-card-modern">
        <div>
          <div class="testimonial-stars-green mb-3">${starsHtml(t.rating)}</div>
          <p class="testimonial-quote-text">"${esc(t.quote)}"</p>
        </div>
        <div class="testimonial-author-wrap">
          <div class="testimonial-avatar">${esc(t.initials || 'YA')}</div>
          <div>
            <div class="testimonial-author-name">${esc(t.author)}</div>
            <div class="testimonial-author-role">${esc(t.role)}</div>
          </div>
        </div>
      </div>
    `).join('');
  }

  function applyTheme(data) {
    const t = data.theme;
    if (!t) return;

    const fontConfigs = {
      poppins: {
        url: 'https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700;800;900&family=Inter:wght@300;400;500;600;700&display=swap',
        body: "'Poppins', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        heading: "'Poppins', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      },
      jakarta: {
        url: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
        body: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
        heading: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
      },
      dmsans: {
        url: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap',
        body: "'DM Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        heading: "'DM Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      },
      playfair: {
        url: 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700;800;900&family=Inter:wght@400;500;600;700&display=swap',
        body: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        heading: "'Playfair Display', Georgia, serif",
      },
      montserrat: {
        url: 'https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800;900&family=Open+Sans:wght@400;500;600;700&display=swap',
        body: "'Open Sans', -apple-system, BlinkMacSystemFont, sans-serif",
        heading: "'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif",
      },
    };

    const radii = {
      sharp: { sm: '0.25rem', md: '0.45rem', lg: '0.65rem' },
      balanced: { sm: '0.5rem', md: '1rem', lg: '1.5rem' },
      soft: { sm: '0.85rem', md: '1.35rem', lg: '2rem' },
    };

    const font = fontConfigs[t.fontPair] || fontConfigs.poppins;
    const rad = radii[t.radiusStyle] || radii.balanced;

    // Load Google Font if different from default
    if (t.fontPair && t.fontPair !== 'poppins') {
      let link = document.getElementById('cms-theme-font');
      if (!link) {
        link = document.createElement('link');
        link.id = 'cms-theme-font';
        link.rel = 'stylesheet';
        document.head.appendChild(link);
      }
      link.href = font.url;
    }

    const gradStart = t.gradStart || t.primary || '#3065a1';
    const gradEnd = t.gradEnd || t.accent || '#ae1ee7';

    const css = `
      :root {
        --primary: ${t.primary || '#1a56db'};
        --primary-hover: ${t.primary || '#1e40af'};
        --accent: ${t.accent || '#7c3aed'};
        --accent-hover: ${t.accent || '#6d28d9'};
        --bg: ${t.lightBg || '#f8fafc'};
        --section-alt: ${t.lightSectionAlt || '#f1f5f9'};
        --card-bg: ${t.lightCardBg || '#ffffff'};
        --text: ${t.lightText || '#0f172a'};
        --grad: linear-gradient(135deg, ${gradStart}, ${gradEnd});
        --grad-hover: linear-gradient(135deg, ${gradStart}, ${gradEnd});
        --radius-sm: ${rad.sm};
        --radius-md: ${rad.md};
        --radius-lg: ${rad.lg};
      }
      body.dark-mode {
        --bg: ${t.darkBg || '#0b0f19'};
        --section-alt: ${t.darkSectionAlt || '#121829'};
        --card-bg: ${t.darkCardBg || '#13192b'};
      }
      body, p, a, li, span, input, textarea, select, button {
        font-family: ${font.body};
      }
      h1, h2, h3, h4, h5, h6, .hero-heading, .section-heading, .navbar-brand {
        font-family: ${font.heading};
      }
    `;

    let styleEl = document.getElementById('cms-theme-overrides');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'cms-theme-overrides';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = css;

    // Default Color Mode (only if user hasn't manually toggled in localStorage)
    const userPref = localStorage.getItem('theme');
    const toggleImg = document.getElementById('toggleIconImg');
    if (!userPref) {
      const wantsDark = t.defaultMode === 'dark' ||
        (t.defaultMode === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.body.classList.toggle('dark-mode', wantsDark);
      if (toggleImg) {
        toggleImg.src = wantsDark ? 'image/icons8-sun-100.png' : 'image/icons8-moon-100.png';
      }
    }

    // Show/hide floating dark mode toggle
    const toggleBtn = document.getElementById('themeToggle');
    if (toggleBtn) {
      toggleBtn.style.display = t.showDarkToggle === false ? 'none' : '';
    }
  }

  function applyGlobal(data, page) {
    const g = data.global;
    if (!g) return;

    // SEO
    const seo = data.seo && data.seo[page];
    if (seo) {
      if (seo.title) document.title = seo.title;
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc && seo.description) metaDesc.setAttribute('content', seo.description);
    }

    // Brand name in navbar & footer
    document.querySelectorAll('.navbar-brand').forEach(el => {
      el.innerHTML = `<i class="bi bi-bookmark-heart-fill me-2"></i>${esc(g.brandName)}`;
    });
    document.querySelectorAll('.footer-brand').forEach(el => {
      el.innerHTML = `<i class="bi bi-bookmark-heart-fill me-2" style="color: var(--accent);"></i>${esc(g.brandName)}`;
    });
    document.querySelectorAll('.footer-tagline').forEach(el => {
      el.textContent = g.tagline;
    });

    // Footer copyright
    document.querySelectorAll('footer .col-md-4.text-md-end > div.mt-2').forEach(el => {
      el.textContent = g.copyright;
    });

    // Social links across nav/profile/footer/contact
    const socialMap = {
      'bi-linkedin': g.socials?.linkedin,
      'bi-youtube': g.socials?.youtube,
      'bi-tiktok': g.socials?.tiktok,
      'bi-facebook': g.socials?.facebook,
    };
    Object.entries(socialMap).forEach(([iconClass, url]) => {
      if (!url) return;
      document.querySelectorAll(`a:has(i.${iconClass})`).forEach(a => {
        a.setAttribute('href', url);
      });
    });

    // Chat greeting & WhatsApp override
    if (g.chatGreeting) {
      const firstMsg = document.querySelector('#chatMessages .chat-msg');
      if (firstMsg) firstMsg.textContent = g.chatGreeting;
    }
    if (g.whatsappNumber) {
      window.CMS_WHATSAPP_NUMBER = g.whatsappNumber;
      window.sendChat = function () {
        const input = document.getElementById('chatInput');
        if (!input) return;
        const msg = input.value.trim();
        if (!msg) return;
        const msgs = document.getElementById('chatMessages');
        msgs.innerHTML += `<div class="chat-msg text-end" style="background:rgba(26,86,219,.1);margin-left:auto;max-width:80%;">${esc(msg)}</div>`;
        input.value = '';
        msgs.scrollTop = msgs.scrollHeight;
        setTimeout(() => {
          msgs.innerHTML += `<div class="chat-msg" style="max-width:80%;">Thanks! Click below to continue on WhatsApp 🟢<br><br><a href="https://wa.me/${encodeURIComponent(g.whatsappNumber)}?text=${encodeURIComponent(msg)}" target="_blank" style="display:inline-block;background:#25D366;color:#fff;padding:8px 16px;border-radius:8px;text-decoration:none;font-weight:600;font-size:13px;"><i class="bi bi-whatsapp me-1"></i>Continue on WhatsApp</a></div>`;
          msgs.scrollTop = msgs.scrollHeight;
        }, 700);
      };
    }
  }

  function applyHome(data) {
    const h = data.home;
    const g = data.global;
    if (!h) return;

    const badge = document.querySelector('#home .hero-badge');
    if (badge && h.heroBadge) badge.innerHTML = `<i class="bi bi-stars me-1"></i>${esc(h.heroBadge)}`;

    const heading = document.querySelector('#home .hero-heading');
    if (heading) {
      heading.innerHTML = `
        <span style="font-size: clamp(1.1rem, 2.2vw, 1.4rem); font-weight: 800; display: block; margin-bottom: 0.5rem; color: var(--accent); letter-spacing: 0.04em;">${esc(h.heroEyebrow)}</span>
        <span class="hero-highlight">${esc(h.heroHighlight)}</span> ${esc(h.heroTitleSuffix)}
      `;
    }

    const desc = document.querySelector('#home .hero-desc');
    if (desc && h.heroDescription) desc.textContent = h.heroDescription;

    const portrait = document.querySelector('#home .hero-portrait-img');
    if (portrait && h.heroPortrait) portrait.src = h.heroPortrait;

    const liveBadge = document.querySelector('#home .hero-live-badge');
    if (liveBadge && g?.availability) {
      liveBadge.innerHTML = `<span class="hero-live-dot"></span> ${esc(g.availability)}`;
    }

    const trustBar = document.querySelector('#home .hero-trust-bar');
    if (trustBar && Array.isArray(h.trustItems) && h.trustItems.length) {
      trustBar.innerHTML = h.trustItems.map(item => `<span><i class="bi bi-check-circle-fill"></i> ${esc(item)}</span>`).join('');
    }

    // Typing words override
    if (Array.isArray(h.typingWords) && h.typingWords.length && typeof window.words !== 'undefined') {
      window.words.length = 0;
      h.typingWords.forEach(w => window.words.push(w));
    }

    // Portfolio Teaser Section
    const projects = data.portfolio?.projects || [];
    const featured = projects.filter(p => p.featuredOnHome !== false);
    const miniCount = document.querySelector('.mini-video-info small');
    if (miniCount) miniCount.textContent = `View ${projects.length} Case Studies`;

    const portSection = document.querySelector('section.py-5.alt-bg');
    if (portSection && featured.length) {
      const pHeading = portSection.querySelector('.section-heading');
      const pSub = portSection.querySelector('.text-center p.text-secondary');
      if (pHeading && h.portfolioSection?.heading) pHeading.textContent = h.portfolioSection.heading;
      if (pSub && h.portfolioSection?.subtitle) pSub.textContent = h.portfolioSection.subtitle;

      const row = portSection.querySelector('.row.g-4');
      if (row) {
        row.innerHTML = featured.map(proj => `
          <div class="col-md-6 col-lg-4">
            <div class="portfolio-card h-100">
              <div class="portfolio-img-wrap" data-lightbox="true" data-src="${esc(proj.image)}" data-title="${esc(proj.lightboxTitle || proj.title)}" data-caption="${esc(proj.lightboxCaption || proj.description)}">
                <img src="${esc(proj.image)}" alt="${esc(proj.title)}" class="portfolio-card-img">
                <div class="preview-overlay">
                  <span class="preview-btn-icon"><i class="bi bi-zoom-in me-1"></i> Preview Image</span>
                </div>
                <span class="portfolio-card-type">${esc(proj.categoryLabel)}</span>
              </div>
              <div class="portfolio-card-body">
                <h3>${esc(proj.title)}</h3>
                <p>${esc(proj.description)}</p>
                <div class="portfolio-card-meta">
                  ${(proj.tags || []).slice(0, 3).map(tag => `<span class="meta-tag">${esc(tag)}</span>`).join('')}
                </div>
                <a href="${esc(proj.caseStudyUrl)}" class="btn-grad mt-auto" style="border-radius: var(--radius-md); font-size: 0.88rem; padding: 0.6rem 1.3rem;">View Case Study <i class="bi bi-arrow-right ms-1"></i></a>
              </div>
            </div>
          </div>
        `).join('');
        if (typeof window.initLightbox === 'function') window.initLightbox();
      }

      const allBtn = portSection.querySelector('.text-center.mt-5 a.btn-grad');
      if (allBtn) {
        allBtn.innerHTML = `<i class="bi bi-grid-3x3-gap-fill me-2"></i> View All ${projects.length} Portfolio Case Studies`;
      }
    }

    // Expertise Teaser
    const expSec = document.getElementById('services');
    if (expSec && h.expertiseSection) {
      const eHead = expSec.querySelector('.section-heading');
      const eSub = expSec.querySelector('.text-center p.text-secondary');
      if (eHead && h.expertiseSection.heading) eHead.textContent = h.expertiseSection.heading;
      if (eSub && h.expertiseSection.subtitle) eSub.textContent = h.expertiseSection.subtitle;
    }

    // About Excerpt
    const aboutEx = document.getElementById('about-excerpt');
    if (aboutEx && h.aboutExcerpt) {
      const ae = h.aboutExcerpt;
      const img = aboutEx.querySelector('.profile-img-container img');
      if (img && ae.image) img.src = ae.image;
      const lbl = aboutEx.querySelector('.section-label');
      if (lbl && ae.label) lbl.textContent = ae.label;
      const hd = aboutEx.querySelector('.section-heading');
      if (hd && ae.heading) hd.textContent = ae.heading;

      const card = aboutEx.querySelector('.about-details-card');
      if (card && Array.isArray(ae.paragraphs)) {
        card.innerHTML = `
          <div class="section-label">${esc(ae.label)}</div>
          <h2 class="section-heading mb-4">${esc(ae.heading)}</h2>
          ${ae.paragraphs.map(p => `<p class="fs-6 text-secondary">${esc(p)}</p>`).join('')}
          <p class="fw-medium text-primary mt-4"><i class="bi bi-quote me-2"></i>${esc(ae.quote)}</p>
          <a href="about.html" class="btn-outline-custom mt-4 d-inline-flex" style="border-radius: var(--radius-pill);">
            Read Full Bio <i class="bi bi-arrow-right ms-2"></i>
          </a>
        `;
      }
    }

    // Testimonials
    const testSec = document.getElementById('testimonials');
    if (testSec && data.testimonials) {
      const th = testSec.querySelector('.section-heading');
      const ts = testSec.querySelector('p.text-secondary');
      if (th && data.testimonials.heading) th.textContent = data.testimonials.heading;
      if (ts && data.testimonials.subtitle) ts.textContent = data.testimonials.subtitle;
      renderTestimonialsTrack(document.getElementById('testimonialTrack'), data.testimonials.items);
    }

    // CTA Banner
    const ctaSec = document.querySelector('section.py-5[style*="var(--grad)"]');
    if (ctaSec && h.cta) {
      const ch = ctaSec.querySelector('h2');
      const cp = ctaSec.querySelector('p');
      if (ch && h.cta.heading) ch.textContent = h.cta.heading;
      if (cp && h.cta.subtitle) cp.textContent = h.cta.subtitle;
    }
  }

  function applyPortfolio(data) {
    const p = data.portfolio;
    if (!p) return;

    const h1 = document.querySelector('.page-hero h1');
    const sub = document.querySelector('.page-hero p.lead');
    if (h1 && p.heroTitle) h1.textContent = p.heroTitle;
    if (sub && p.heroSubtitle) sub.textContent = p.heroSubtitle;

    const projects = p.projects || [];
    const filterNav = document.querySelector('.portfolio-filter-nav');
    if (filterNav && projects.length) {
      const cats = [];
      const seen = new Set();
      projects.forEach(pr => {
        if (pr.category && !seen.has(pr.category)) {
          seen.add(pr.category);
          cats.push({ slug: pr.category, label: pr.categoryLabel || pr.category });
        }
      });
      filterNav.innerHTML = `
        <button class="portfolio-filter-btn active" onclick="filterPortfolio('all', this)">All Projects (${projects.length})</button>
        ${cats.map(c => `<button class="portfolio-filter-btn" onclick="filterPortfolio('${esc(c.slug)}', this)">${esc(c.label)}</button>`).join('')}
      `;
    }

    const grid = document.getElementById('portfolioGrid');
    if (grid && projects.length) {
      grid.innerHTML = projects.map(proj => `
        <div class="col-md-6 col-lg-4 portfolio-item" data-category="${esc(proj.category)}">
          <div class="portfolio-card h-100">
            <div class="portfolio-img-wrap" data-lightbox="true" data-src="${esc(proj.image)}" data-title="${esc(proj.lightboxTitle || proj.title)}" data-caption="${esc(proj.lightboxCaption || proj.description)}">
              <img src="${esc(proj.image)}" alt="${esc(proj.title)}" class="portfolio-card-img">
              <div class="preview-overlay">
                <span class="preview-btn-icon"><i class="bi bi-zoom-in me-1"></i> Preview Image</span>
              </div>
              <span class="portfolio-card-type">${esc(proj.categoryLabel)}</span>
            </div>
            <div class="portfolio-card-body">
              <h3>${esc(proj.title)}</h3>
              <p>${esc(proj.description)}</p>
              ${proj.audience ? `<div class="mb-2"><strong class="text-dark small">Audience:</strong> <span class="small text-secondary">${esc(proj.audience)}</span></div>` : ''}
              <div class="portfolio-card-meta mb-3">
                ${(proj.tags || []).map(tag => `<span class="meta-tag">${esc(tag)}</span>`).join('')}
              </div>
              <a href="${esc(proj.caseStudyUrl)}" class="btn-grad mt-auto" style="border-radius: var(--radius-md); font-size: 0.88rem; padding: 0.6rem 1.3rem;">View Case Study <i class="bi bi-arrow-right ms-1"></i></a>
            </div>
          </div>
        </div>
      `).join('');
      if (typeof window.initLightbox === 'function') window.initLightbox();
    }

    // Process steps
    const procSec = document.querySelector('section.py-5.bg-white');
    if (procSec && p.process) {
      const ph = procSec.querySelector('.section-heading');
      if (ph && p.process.heading) ph.textContent = p.process.heading;
      const row = procSec.querySelector('.row.g-4');
      if (row && Array.isArray(p.process.steps)) {
        row.innerHTML = p.process.steps.map(st => `
          <div class="col-md-6 col-lg-3">
            <div class="expertise-card p-4 text-center">
              <div class="expertise-icon mx-auto mb-3"><i class="bi ${esc(st.icon || 'bi-check-circle')}"></i></div>
              <h4 class="fw-bold mb-2">${esc(st.title)}</h4>
              <p class="small text-secondary mb-0">${esc(st.description)}</p>
            </div>
          </div>
        `).join('');
      }
    }
  }

  function applyAbout(data) {
    const a = data.about;
    const g = data.global;
    if (!a) return;

    const h1 = document.querySelector('.page-hero h1');
    const sub = document.querySelector('.page-hero p');
    if (h1 && a.heroTitle) h1.textContent = a.heroTitle;
    if (sub && a.heroSubtitle) sub.textContent = a.heroSubtitle;

    const img = document.querySelector('.profile-img-container-lg img');
    if (img && a.profileImage) img.src = a.profileImage;

    const bioCard = document.querySelector('.col-lg-8 .about-details-card');
    if (bioCard && Array.isArray(a.bioParagraphs)) {
      bioCard.innerHTML = `
        <div class="pullquote">${esc(a.pullquote)}</div>
        ${a.bioParagraphs.map(p => `<p class="bio-paragraph">${esc(p)}</p>`).join('')}
      `;
    }

    const timeline = document.querySelector('.credentials-section .timeline');
    if (timeline && Array.isArray(a.credentials)) {
      timeline.innerHTML = a.credentials.map((c, idx) => `
        <div class="timeline-item ${idx % 2 === 0 ? 'gsap-fade-left' : 'gsap-fade-right'}">
          <div class="timeline-dot"><i class="bi ${esc(c.icon || 'bi-award-fill')}"></i></div>
          <div class="timeline-card">
            <p class="tl-meta">${esc(c.meta)}</p>
            <h4>${esc(c.title)}</h4>
            <p>${esc(c.description)}</p>
          </div>
        </div>
      `).join('');
    }

    const valuesRow = document.querySelector('.values-section .row.g-4');
    if (valuesRow && Array.isArray(a.values)) {
      valuesRow.innerHTML = a.values.map(v => `
        <div class="col-lg-4 col-md-6">
          <div class="value-card">
            <div class="value-icon"><i class="bi ${esc(v.icon || 'bi-star')}"></i></div>
            <h3>${esc(v.title)}</h3>
            <p>${esc(v.description)}</p>
          </div>
        </div>
      `).join('');
    }

    // Testimonials on About
    const testSec = document.getElementById('testimonials');
    if (testSec && data.testimonials) {
      const th = testSec.querySelector('.section-heading');
      const ts = testSec.querySelector('p.text-secondary');
      if (th && data.testimonials.heading) th.textContent = data.testimonials.heading;
      if (ts && data.testimonials.subtitle) ts.textContent = data.testimonials.subtitle;
      renderTestimonialsTrack(document.getElementById('testimonialTrackAbout'), data.testimonials.items);
    }

    // Connect cards
    const connectCards = document.querySelectorAll('.connect-item-card');
    if (connectCards.length >= 4 && g) {
      const emailLink = connectCards[0].querySelector('a');
      if (emailLink) { emailLink.href = `mailto:${g.email}`; emailLink.textContent = g.email; }
      const phoneLink = connectCards[1].querySelector('a');
      if (phoneLink) { phoneLink.href = `tel:${g.phone.replace(/[^0-9+]/g, '')}`; phoneLink.textContent = g.phone; }
      const locSpan = connectCards[2].querySelector('span');
      if (locSpan) locSpan.textContent = g.locationFull || g.location;
      const availSpan = connectCards[3].querySelector('span');
      if (availSpan) availSpan.textContent = g.availability;
    }
  }

  function applyExpertise(data) {
    const ex = data.expertise;
    if (!ex) return;

    const badge = document.querySelector('.page-hero .hero-badge');
    if (badge && ex.heroBadge) badge.innerHTML = `<i class="bi bi-award-fill me-2"></i> ${esc(ex.heroBadge)}`;
    const h1 = document.querySelector('.page-hero h1');
    if (h1 && ex.heroTitle) h1.textContent = ex.heroTitle;
    const sub = document.querySelector('.page-hero p.lead');
    if (sub && ex.heroSubtitle) sub.textContent = ex.heroSubtitle;

    const areasRow = document.querySelector('#expertise-areas .row.g-4');
    if (areasRow && Array.isArray(ex.areas)) {
      areasRow.innerHTML = ex.areas.map(ar => `
        <div class="col-md-6 col-xl-4">
          <div class="expertise-card">
            <div class="expertise-icon"><i class="bi ${esc(ar.icon || 'bi-award')}"></i></div>
            <h3>${esc(ar.title)}</h3>
            <p style="font-size:0.88rem; margin-bottom:1rem;">${esc(ar.description)}</p>
            <ul>
              ${(ar.bullets || []).map(b => `<li>${esc(b)}</li>`).join('')}
            </ul>
          </div>
        </div>
      `).join('');
    }

    const toolGrids = document.querySelectorAll('#tools-methods .tools-grid');
    if (toolGrids[0] && Array.isArray(ex.softwareTools)) {
      toolGrids[0].innerHTML = ex.softwareTools.map(t => `<span class="tool-chip"><i class="bi bi-check2-circle"></i> ${esc(t)}</span>`).join('');
    }
    if (toolGrids[1] && Array.isArray(ex.frameworks)) {
      toolGrids[1].innerHTML = ex.frameworks.map(f => `<span class="tool-chip"><i class="bi bi-lightbulb-fill"></i> ${esc(f)}</span>`).join('');
    }

    const philQuote = document.querySelector('#philosophy blockquote');
    if (philQuote && ex.philosophyQuote) philQuote.textContent = `"${ex.philosophyQuote}"`;
  }

  function applyResume(data) {
    const r = data.resume;
    const g = data.global;
    if (!r) return;

    const iframe = document.querySelector('.resume-embed-container iframe');
    if (iframe && r.embedUrl) iframe.src = r.embedUrl;

    const updatedLabel = document.querySelector('.contact-card p.text-center.small.text-muted');
    if (updatedLabel && g?.resumeUpdatedLabel) {
      updatedLabel.innerHTML = `<i class="bi bi-check-circle-fill text-success me-1"></i> ${esc(g.resumeUpdatedLabel)}`;
    }

    // Printable HTML resume card
    const resumeCard = document.querySelector('.col-lg-8 .about-details-card');
    if (resumeCard && g) {
      resumeCard.innerHTML = `
        <div class="border-bottom pb-4 mb-4">
          <h2 class="h3 fw-bold mb-1">${esc(g.fullName)}</h2>
          <div class="text-primary fw-semibold mb-2">${esc(g.tagline)} | ${esc(g.secondaryRole)}</div>
          <p class="small text-secondary mb-0">${esc(g.location)} · ${esc(g.email)} · ${esc(g.phone)} · <a href="${esc(g.socials?.linkedin || '#')}" target="_blank">LinkedIn Profile</a></p>
        </div>
        <div class="mb-4">
          <h4 class="h5 fw-bold text-dark border-start border-3 border-primary ps-2 mb-3">Executive Summary</h4>
          <p class="text-secondary small leading-relaxed">${esc(r.summary)}</p>
        </div>
        <div class="mb-4">
          <h4 class="h5 fw-bold text-dark border-start border-3 border-primary ps-2 mb-3">Professional Experience</h4>
          ${(r.experience || []).map(ex => `
            <div class="mb-4">
              <div class="d-flex justify-content-between align-items-start flex-wrap">
                <h5 class="h6 fw-bold mb-0">${esc(ex.role)}</h5>
                <span class="badge bg-light text-dark border">${esc(ex.period)}</span>
              </div>
              <div class="small text-muted mb-2">${esc(ex.organization)}</div>
              <ul class="small text-secondary ps-3 mb-0">
                ${(ex.bullets || []).map(b => `<li>${esc(b)}</li>`).join('')}
              </ul>
            </div>
          `).join('')}
        </div>
        <div>
          <h4 class="h5 fw-bold text-dark border-start border-3 border-primary ps-2 mb-3">Education &amp; Credentials</h4>
          ${(r.education || []).map(ed => `
            <div class="d-flex justify-content-between align-items-start mb-2">
              <div>
                <strong class="text-dark small">${esc(ed.degree)}</strong>
                <div class="small text-muted">${esc(ed.institution)}</div>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }

    // Competencies tags
    const compContainer = document.querySelector('.col-lg-4 .about-details-card:last-child .d-flex.flex-wrap');
    if (compContainer && Array.isArray(r.competencies)) {
      compContainer.innerHTML = r.competencies.map(c => `<span class="meta-tag">${esc(c)}</span>`).join('');
    }
  }

  function applyContact(data) {
    const c = data.contact;
    const g = data.global;
    if (!c) return;

    const h1 = document.querySelector('.page-hero h1');
    const sub = document.querySelector('.page-hero p.lead');
    if (h1 && c.heroTitle) h1.textContent = c.heroTitle;
    if (sub && c.heroSubtitle) sub.textContent = c.heroSubtitle;

    const infoItems = document.querySelectorAll('#contactInfo .contact-info-item');
    if (infoItems.length >= 4 && g) {
      const eLink = infoItems[0].querySelector('a');
      if (eLink) { eLink.href = `mailto:${g.email}`; eLink.textContent = g.email; }
      const pLink = infoItems[1].querySelector('a');
      if (pLink) { pLink.href = `tel:${g.phone.replace(/[^0-9+]/g, '')}`; pLink.textContent = g.phone; }
      const loc = infoItems[2].querySelector('.contact-info-value');
      if (loc) loc.textContent = `Based in ${g.location} · Remote Worldwide`;
      const avail = infoItems[3].querySelector('.contact-info-value');
      if (avail) avail.textContent = g.availabilityDetail || g.availability;
    }

    if (g?.calendlyUrl) {
      const calBtn = document.querySelector('.btn-calendly');
      if (calBtn) calBtn.href = g.calendlyUrl;
    }

    const form = document.getElementById('contactFormEl');
    if (form && g?.formspreeUrl) form.setAttribute('action', g.formspreeUrl);

    const select = document.getElementById('contactInterest');
    if (select && Array.isArray(c.inquiryTopics) && c.inquiryTopics.length) {
      select.innerHTML = `<option value="" disabled selected>Select a topic...</option>` +
        c.inquiryTopics.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
    }

    const faqList = document.getElementById('faqList');
    if (faqList && Array.isArray(c.faqs) && c.faqs.length) {
      faqList.innerHTML = c.faqs.map(f => `
        <div class="faq-item">
          <button class="faq-question" onclick="toggleFaq(this)">
            ${esc(f.question)}
            <i class="bi bi-chevron-down"></i>
          </button>
          <div class="faq-answer">${esc(f.answer)}</div>
        </div>
      `).join('');
    }
  }

  async function hydrateFromCms() {
    try {
      const res = await fetch(`cms/data/site-data.json?v=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const page = detectPage();

      applyTheme(data);
      applyGlobal(data, page);
      if (page === 'home') applyHome(data);
      else if (page === 'portfolio') applyPortfolio(data);
      else if (page === 'about') applyAbout(data);
      else if (page === 'expertise') applyExpertise(data);
      else if (page === 'resume') applyResume(data);
      else if (page === 'contact') applyContact(data);
    } catch {
      // Fail silently — static HTML remains fully intact
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hydrateFromCms);
  } else {
    hydrateFromCms();
  }
})();
