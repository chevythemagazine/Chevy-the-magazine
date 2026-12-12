const fs = require('fs');
const path = require('path');

const htmlFile = path.join(__dirname, 'index.html');
const issuesDir = path.join(__dirname, 'issues');
const allowedExts = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];

if (!fs.existsSync(htmlFile)) {
  console.log('Skipped: Could not find index.html');
  process.exit(1);
}

if (!fs.existsSync(issuesDir)) {
  console.log('Skipped: Could not find issues folder');
  process.exit(1);
}

// 1. Read all valid image files currently in 'issues/'
const files = fs.readdirSync(issuesDir).filter(file => {
  const ext = path.extname(file).toLowerCase();
  return allowedExts.includes(ext);
});

let mainImage = null;
const posters = [];

files.forEach(file => {
  const baseName = path.parse(file).name.trim().toLowerCase();
  if (baseName === 'main' || baseName === 'cover') {
    mainImage = file;
  } else {
    // Supports poster1, poster 1, poster_1, poster-1, posterX, etc.
    const numMatch = baseName.match(/(\d+)/);
    posters.push({
      file,
      num: numMatch ? parseInt(numMatch[1], 10) : Number.MAX_SAFE_INTEGER,
      name: baseName
    });
  }
});

// Sort numerically first (poster1, poster 2, poster10...), then alphabetically
posters.sort((a, b) => {
  if (a.num !== b.num) return a.num - b.num;
  return a.name.localeCompare(b.name);
});

// Split posters to the left and right of 'main'
const mid = Math.ceil(posters.length / 2);
const leftPosters = posters.slice(0, mid);
const rightPosters = posters.slice(mid);

const orderedSlides = [];

leftPosters.forEach(p => {
  orderedSlides.push(
    `      <div class="issue-slide" onclick="centerIssueSlide(this)">\n` +
    `        <img src="issues/${p.file}" alt="${path.parse(p.file).name}" class="issue-slide-img">\n` +
    `      </div>`
  );
});

if (mainImage) {
  orderedSlides.push(
    `      <div class="issue-slide is-cover is-active" onclick="centerIssueSlide(this)">\n` +
    `        <img src="issues/${mainImage}" alt="Issue Cover" class="issue-slide-img">\n` +
    `      </div>`
  );
}

rightPosters.forEach(p => {
  orderedSlides.push(
    `      <div class="issue-slide" onclick="centerIssueSlide(this)">\n` +
    `        <img src="issues/${p.file}" alt="${path.parse(p.file).name}" class="issue-slide-img">\n` +
    `      </div>`
  );
});

let content = fs.readFileSync(htmlFile, 'utf8');
const originalContent = content;

// 2. Inject updated slides between <!-- ISSUES_START --> and <!-- ISSUES_END -->
const newBlock = `<!-- ISSUES_START -->\n\n${orderedSlides.join('\n')}\n\n      <!-- ISSUES_END -->`;
const issuesRegex = /<!-- ISSUES_START -->[\s\S]*?<!-- ISSUES_END -->/;

if (!issuesRegex.test(content)) {
  console.log('Error: Could not find <!-- ISSUES_START --> markers in index.html');
  process.exit(1);
}
content = content.replace(issuesRegex, newBlock);

// 3. Fix shadow clipping/visibility and add relative positioning to carousel track CSS
content = content.replace(
  /\.issues-carousel-track\s*\{[\s\S]*?\}/,
  `.issues-carousel-track {
      position: relative;
      display: flex;
      align-items: center;
      gap: 32px;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scroll-behavior: smooth;
      /* Extra vertical padding prevents overflow-x from clipping slide shadows */
      padding: 24px calc(50% - 122px) 38px calc(50% - 122px);
      scrollbar-width: none;
      -ms-overflow-style: none;
      user-select: none;
      cursor: grab;
    }
    .issues-carousel-track:active {
      cursor: grabbing;
    }`
);

content = content.replace(
  /\.issue-slide\s*\{[\s\S]*?\}\s*\.issue-slide\.is-active\s*\{[\s\S]*?\}/,
  `.issue-slide {
      flex: 0 0 244px;
      aspect-ratio: 3 / 4.15;
      scroll-snap-align: center;
      opacity: 0.55;
      transform: scale(0.95);
      transition: opacity 0.3s ease, transform 0.3s ease, box-shadow 0.3s ease;
      cursor: pointer;
      position: relative;
      background-color: #fffefe;
      box-shadow: 0 8px 20px rgba(31, 27, 25, 0.14);
      overflow: hidden;
    }
    .issue-slide.is-active {
      opacity: 1;
      transform: scale(1);
      box-shadow: 0 14px 32px rgba(31, 27, 25, 0.28);
    }`
);

// 4. Add mouse-wheel & click-and-drag scrolling support to carousel JS
content = content.replace(
  /function centerIssueSlide[\s\S]*?function initIssuesCarousel[\s\S]*?\n    \}/,
  `let carouselDragged = false;

    function centerIssueSlide(slideEl, smooth = true) {
      if (carouselDragged) {
        carouselDragged = false;
        return;
      }
      const track = document.getElementById('issues-carousel-track');
      if (!track || !slideEl) return;
      const targetScrollLeft = slideEl.offsetLeft - (track.clientWidth / 2) + (slideEl.clientWidth / 2);
      track.scrollTo({
        left: targetScrollLeft,
        behavior: smooth ? 'smooth' : 'auto'
      });
    }

    function initIssuesCarousel() {
      const track = document.getElementById('issues-carousel-track');
      if (!track) return;

      track.addEventListener('scroll', () => {
        window.requestAnimationFrame(updateActiveCarouselSlide);
      }, { passive: true });

      // Allow mouse-wheel vertical scroll to scroll the carousel horizontally
      track.addEventListener('wheel', (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          track.scrollBy({ left: e.deltaY, behavior: 'smooth' });
        }
      }, { passive: false });

      // Allow click-and-drag scrolling with a mouse
      let isDown = false;
      let startX = 0;
      let scrollStart = 0;

      track.addEventListener('mousedown', (e) => {
        isDown = true;
        carouselDragged = false;
        startX = e.pageX;
        scrollStart = track.scrollLeft;
        track.style.scrollSnapType = 'none';
        track.style.scrollBehavior = 'auto';
      });

      window.addEventListener('mousemove', (e) => {
        if (!isDown) return;
        const dx = e.pageX - startX;
        if (Math.abs(dx) > 4) carouselDragged = true;
        track.scrollLeft = scrollStart - dx;
      });

      window.addEventListener('mouseup', () => {
        if (!isDown) return;
        isDown = false;
        track.style.scrollSnapType = 'x mandatory';
        track.style.scrollBehavior = 'smooth';
      });

      // Automatically center the image named with "cover" or "main" on load
      const coverSlide = track.querySelector('.issue-slide.is-cover') ||
                         track.querySelectorAll('.issue-slide')[Math.floor(track.querySelectorAll('.issue-slide').length / 2)];
      if (coverSlide) {
        setTimeout(() => {
          centerIssueSlide(coverSlide, false);
          updateActiveCarouselSlide();
        }, 30);
      }
    }`
);

if (content !== originalContent) {
  fs.writeFileSync(htmlFile, content, 'utf8');
  console.log(`Success! Updated issues carousel in index.html (${orderedSlides.length} image(s))`);
} else {
  console.log('Already up to date: index.html');
}