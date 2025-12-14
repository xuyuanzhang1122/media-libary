let API_BASE = '/api';

// 自动探测后端地址，兼容局域网访问的开发模式和 Electron 环境
async function resolveApiBase() {
  // 如果在 Electron 环境中，直接使用本地地址
  if (window.electronAPI && window.electronAPI.isElectron) {
    const base = await window.electronAPI.getApiBase();
    console.log('Electron 环境，使用 API 地址:', base);
    return base;
  }

  const saved = localStorage.getItem('apiBase');
  const { protocol, hostname, port } = window.location;
  const candidates = [];

  if (saved) candidates.push(saved);

  // Vite/本地开发端口：优先尝试同机 4000 端口，支持通过局域网 IP 访问
  const devPorts = new Set(['5173', '4173']);
  if (devPorts.has(port)) {
    candidates.push(`${protocol}//${hostname || 'localhost'}:4000/api`);
  }

  // 默认走反向代理（Docker/Nginx）
  candidates.push('/api');

  const tested = new Set();
  for (const base of candidates) {
    if (!base || tested.has(base)) continue;
    tested.add(base);
    if (await canReachApi(base)) {
      if (base !== saved) {
        localStorage.setItem('apiBase', base);
      }
      return base;
    }
  }

  return saved || '/api';
}

async function canReachApi(base) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const resp = await fetch(`${base}/health`, { cache: 'no-store', signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return false;
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return false;
    const data = await resp.json().catch(() => null);
    return !!(data && (data.ok || data.service));
  } catch (_err) {
    return false;
  }
}

// DOM Elements
const videoGrid = document.getElementById('videoGrid');
const searchInput = document.getElementById('search');
const categorySelect = document.getElementById('category');
const refreshBtn = document.getElementById('refreshBtn');
const batchAiBtn = document.getElementById('batchAiBtn');
const settingsBtn = document.getElementById('settingsBtn');

// Novel Elements
const navVideos = document.getElementById('navVideos');
const navNovels = document.getElementById('navNovels');
const novelGrid = document.getElementById('novelGrid');
const readerModal = document.getElementById('readerModal');
const readerTitle = document.getElementById('readerTitle');
const readerBody = document.getElementById('readerBody');
const readerSummary = document.getElementById('readerSummary');
const refreshNovelsBtn = document.getElementById('refreshNovelsBtn');
const regenSummaryBtn = document.getElementById('regenSummaryBtn');

// Modals
const previewModal = document.getElementById('previewModal');
const settingsModal = document.getElementById('settingsModal');

// Preview Modal Elements
const modalTitle = document.getElementById('modalTitle');
const playerContainer = document.getElementById('playerContainer');
const editCategory = document.getElementById('editCategory');
const thumbUpload = document.getElementById('thumbUpload');
const reclassifyBtn = document.getElementById('reclassifyBtn');
const aiStatus = document.getElementById('aiStatus');
const feedbackBtn = document.getElementById('feedbackBtn');
const fileInfo = document.getElementById('fileInfo');
const summaryInput = document.getElementById('summaryInput');
const summarizeBtn = document.getElementById('summarizeBtn');
const saveSummaryBtn = document.getElementById('saveSummaryBtn');
const renameInput = document.getElementById('renameInput');
const renameBtn = document.getElementById('renameBtn');
const fitModeBtn = document.getElementById('fitModeBtn');

// Settings Modal Elements
const newCategoryInput = document.getElementById('newCategoryInput');
const addCategoryBtn = document.getElementById('addCategoryBtn');
const categoryList = document.getElementById('categoryList');

// Config Elements
const configApiKey = document.getElementById('configApiKey');
const configApiBase = document.getElementById('configApiBase');
const configModel = document.getElementById('configModel');
const configNovelModel = document.getElementById('configNovelModel');
const saveConfigBtn = document.getElementById('saveConfigBtn');
const testConfigBtn = document.getElementById('testConfigBtn');
const configStatus = document.getElementById('configStatus');

// Upload Elements
const uploadBtn = document.getElementById('uploadBtn');
const uploadModal = document.getElementById('uploadModal');
const uploadFileType = document.getElementById('uploadFileType');
const uploadCategory = document.getElementById('uploadCategory');
const uploadCategoryGroup = document.getElementById('uploadCategoryGroup');
const uploadFileInput = document.getElementById('uploadFileInput');
const uploadFileList = document.getElementById('uploadFileList');
const startUploadBtn = document.getElementById('startUploadBtn');
const pauseUploadBtn = document.getElementById('pauseUploadBtn');
const cancelUploadBtn = document.getElementById('cancelUploadBtn');

let allCategories = [];
let currentVideo = null;
let currentRotation = 0;
const hoverSummaryBubble = document.createElement('div');
hoverSummaryBubble.className = 'hover-summary-bubble';
document.body.appendChild(hoverSummaryBubble);

function toggleFitMode() {
  const video = document.getElementById('streamVideo');
  if (!video) return;
  
  if (video.style.objectFit === 'cover') {
    video.style.objectFit = 'contain';
    fitModeBtn.textContent = '填充模式';
  } else {
    video.style.objectFit = 'cover';
    fitModeBtn.textContent = '完整模式';
  }
}

function toggleFitMode() {
  const video = document.getElementById('streamVideo');
  if (!video) return;
  
  if (video.style.objectFit === 'cover') {
    video.style.objectFit = 'contain';
    fitModeBtn.textContent = '填充模式';
  } else {
    video.style.objectFit = 'cover';
    fitModeBtn.textContent = '完整模式';
  }
}

// Init
init();

async function init() {
  API_BASE = await resolveApiBase();
  console.log('API base:', API_BASE);
  setupEventListeners();
  await loadConfig();
  await fetchCategories();
  await loadVideos();
}

function setupEventListeners() {
  searchInput.addEventListener('input', debounce(loadVideos, 300));
  categorySelect.addEventListener('change', loadVideos);
  refreshBtn.addEventListener('click', refreshAndReclassify);
  batchAiBtn.addEventListener('click', runBatchAiClassification);
  
  navVideos.addEventListener('click', () => switchView('videos'));
  navNovels.addEventListener('click', () => switchView('novels'));
  refreshNovelsBtn.addEventListener('click', loadNovels);
  regenSummaryBtn.addEventListener('click', () => regenerateNovelSummary());

  settingsBtn.addEventListener('click', () => {
    openModal('settingsModal');
    loadConfig(); // 打开设置时刷新配置
  });
  
  addCategoryBtn.addEventListener('click', addCategory);
  
  // Config buttons
  if (saveConfigBtn) saveConfigBtn.addEventListener('click', saveConfig);
  if (testConfigBtn) testConfigBtn.addEventListener('click', testConfig);
  
  // Fix thumbnails button
  const fixThumbnailsBtn = document.getElementById('fixThumbnailsBtn');
  if (fixThumbnailsBtn) {
    fixThumbnailsBtn.addEventListener('click', fixAllThumbnails);
  }
  
  // Upload buttons
  if (uploadBtn) uploadBtn.addEventListener('click', openUploadModal);
  if (uploadFileType) uploadFileType.addEventListener('change', handleFileTypeChange);
  if (uploadFileInput) uploadFileInput.addEventListener('change', handleFileSelection);
  if (startUploadBtn) startUploadBtn.addEventListener('click', startUpload);
  if (pauseUploadBtn) pauseUploadBtn.addEventListener('click', pauseUpload);
  if (cancelUploadBtn) cancelUploadBtn.addEventListener('click', cancelUpload);
  
  editCategory.addEventListener('change', updateVideoCategory);
  thumbUpload.addEventListener('change', uploadThumbnail);
  reclassifyBtn.addEventListener('click', runAiClassification);
  feedbackBtn.addEventListener('click', submitFeedback);
  renameBtn.addEventListener('click', renameFile);
  summarizeBtn.addEventListener('click', summarizeCurrentFrame);
  saveSummaryBtn.addEventListener('click', saveSummaryText);
  if (fitModeBtn) fitModeBtn.addEventListener('click', toggleFitMode);
  
  setupStreamProgress();

  // Close modals on outside click
  window.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) {
      closeModal(e.target.id);
    }
  });
}

// --- Data Fetching ---

async function fetchCategories() {
  try {
    const resp = await fetch(`${API_BASE}/categories`);
    const data = await resp.json();
    allCategories = data.items || [];
    renderCategoryOptions();
    renderSettingsCategories();
  } catch (err) {
    console.error('Failed to fetch categories', err);
  }
}

async function loadVideos() {
  const q = searchInput.value.trim();
  const category = categorySelect.value;
  const params = new URLSearchParams();
  if (q) params.append('q', q);
  if (category) params.append('category', category);

  videoGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--text-secondary);">加载中...</div>';
  
  try {
    const resp = await fetch(`${API_BASE}/videos?${params.toString()}`);
    const data = await resp.json();
    const fixed = (data.items || []).map(normalizeMediaUrls);
    renderVideos(fixed);
  } catch (err) {
    console.error(err);
    videoGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--danger);">加载失败，请检查后端服务。</div>';
  }
}

async function refreshAndReclassify() {
  const originalText = refreshBtn.textContent;
  refreshBtn.disabled = true;
  refreshBtn.textContent = '刷新文件 & 重分类...';
  
  try {
    const resp = await fetch(`${API_BASE}/reclassify-all`, { method: 'POST', cache: 'no-store' });
    if (!resp.ok) throw new Error('Reclassify failed');
    const data = await resp.json();
    await fetchCategories();
    await loadVideos();
    const added = data.resync?.added || 0;
    const removed = data.resync?.removed || 0;
    refreshBtn.textContent = `完成 ✓(${data.successCount || 0}) 新:${added} 删:${removed}`;
    setTimeout(() => { refreshBtn.textContent = originalText; }, 1200);
  } catch (err) {
    console.error('重新分类失败', err);
    alert('重新分类失败，请稍后重试');
    refreshBtn.textContent = originalText;
  } finally {
    refreshBtn.disabled = false;
  }
}

// --- Rendering ---

function renderCategoryOptions() {
  const currentVal = categorySelect.value;
  const opts = ['<option value="">全部分类</option>'].concat(
    allCategories.map(c => `<option value="${c}">${c}</option>`)
  );
  categorySelect.innerHTML = opts.join('');
  categorySelect.value = currentVal;

  // Edit dropdown
  editCategory.innerHTML = allCategories.map(c => `<option value="${c}">${c}</option>`).join('');
}

function renderSettingsCategories() {
  categoryList.innerHTML = allCategories.map(c => `
    <div class="category-tag">
      ${c}
      <button onclick="deleteCategory('${c}')">&times;</button>
    </div>
  `).join('');
}

function renderVideos(items) {
  if (!items.length) {
    videoGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--text-secondary);">暂无视频</div>';
    return;
  }

  videoGrid.innerHTML = '';
  items.forEach(item => {
    const card = document.createElement('div');
    card.className = 'card video-card';
    card.dataset.id = item.id;
    
    const isVideo = (item.tags || []).includes('视频');
    const summary = item.summary || '暂无简介';
    
    const lockStatus = item.lockedByFeedback ? '🔒 已锁定' : '🔓 未锁定';
    const lockClass = item.lockedByFeedback ? 'locked' : 'unlocked';
    
    card.innerHTML = `
      <div class="thumb-wrapper">
        <img src="${item.thumbnail || ''}" onerror="this.src='https://via.placeholder.com/400x225?text=暂无预览'" alt="${item.title}" />
        ${isVideo ? `
          <div class="play-icon">
            <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
          </div>
          <div class="preview-progress">
            <div class="preview-progress-bar"></div>
          </div>
        ` : ''}
      </div>
      <div class="card-content">
        <div class="card-title" title="${item.title}">${item.title}</div>
        <div class="card-meta">
          <span class="badge">${item.category}</span>
          <span>${isVideo ? '视频' : '图片'}</span>
          <span class="lock-status ${lockClass}">${lockStatus}</span>
        </div>
        <div class="card-summary" title="${summary}">${summary}</div>
      </div>
    `;

    card.addEventListener('click', () => openPreview(item));

    if (isVideo) {
      const thumbWrapper = card.querySelector('.thumb-wrapper');
      let hoverTimeout;
      let previewState = { video: null, progressInterval: null };
      
      card.addEventListener('mouseenter', () => {
        hoverTimeout = setTimeout(() => {
          playHoverPreview(item, thumbWrapper, previewState);
        }, 400);
      });
      
      card.addEventListener('mouseleave', () => {
        clearTimeout(hoverTimeout);
        stopHoverPreview(thumbWrapper, previewState);
      });
    }

    videoGrid.appendChild(card);
  });
}

// --- Preview & Playback ---

function playHoverPreview(item, container, state) {
  if (!container || container.querySelector('video.preview-video')) return;

  const video = document.createElement('video');
  video.className = 'preview-video';
  video.src = `${API_BASE}/stream/${item.id}?preview=true`;
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true; // 确保自动播放
  video.preload = 'auto';
  video.loop = true;
  
  state.video = video;
  
  // 隐藏播放图标
  const playIcon = container.querySelector('.play-icon');
  if (playIcon) playIcon.style.opacity = '0';
  
  // 获取进度条
  const progressBar = container.querySelector('.preview-progress-bar');
  
  // 视频加载后开始播放
  const startPlay = () => {
    video.play().then(() => {
      // 添加 playing 类触发淡入动画
      requestAnimationFrame(() => {
        video.classList.add('playing');
      });
    }).catch((e) => {
      console.warn('Auto-play failed:', e);
    });
  };

  video.addEventListener('canplay', startPlay);
  
  // 更新进度条
  video.addEventListener('timeupdate', () => {
    if (progressBar && video.duration) {
      const progress = (video.currentTime / video.duration) * 100;
      progressBar.style.width = `${progress}%`;
    }
  });
  
  container.appendChild(video);
}

function stopHoverPreview(container, state) {
  if (!container) return;
  
  // 清除进度更新
  if (state.progressInterval) {
    clearInterval(state.progressInterval);
    state.progressInterval = null;
  }
  
  const video = container.querySelector('video.preview-video');
  if (video) {
    video.classList.remove('playing');
    // 等待淡出动画完成后移除
    setTimeout(() => {
      video.pause();
      video.src = '';
      video.remove();
    }, 400);
  }
  
  // 恢复播放图标
  const playIcon = container.querySelector('.play-icon');
  if (playIcon) playIcon.style.opacity = '';
  
  // 重置进度条
  const progressBar = container.querySelector('.preview-progress-bar');
  if (progressBar) {
    progressBar.style.transition = 'none';
    progressBar.style.width = '0%';
    setTimeout(() => {
      progressBar.style.transition = '';
    }, 50);
  }
  
  state.video = null;
}

function openPreview(item) {
  currentVideo = item;
  currentRotation = 0;
  modalTitle.textContent = item.title;
  editCategory.value = item.category;
  updateLockStatusUI(item);
  fileInfo.textContent = `路径: ${item.path}`;
  summaryInput.value = item.summary || '';
  renameInput.value = item.title;
  
  const isImage = (item.tags || []).includes('图片');
  playerContainer.innerHTML = '';
  
  if (isImage) {
    const img = document.createElement('img');
    img.src = item.path;
    img.crossOrigin = 'anonymous';
    playerContainer.appendChild(img);
  } else {
    const video = document.createElement('video');
    video.src = `${API_BASE}/stream/${item.id}`;
    video.controls = true;
    video.autoplay = true;
    video.loop = true;
    video.className = 'preview-main';
    video.crossOrigin = 'anonymous';
    playerContainer.appendChild(video);
    
    const overlay = document.createElement('div');
    overlay.className = 'player-overlay-controls';
    const rotateBtn = document.createElement('button');
    rotateBtn.className = 'pill-btn';
    rotateBtn.textContent = '旋转90°';
    rotateBtn.onclick = rotateCurrentVideo;
    overlay.appendChild(rotateBtn);
    playerContainer.appendChild(overlay);
  }
  
  openModal('previewModal');
}

// --- Actions ---

async function updateVideoCategory() {
  if (!currentVideo) return;
  const category = editCategory.value;
  
  try {
    await fetch(`${API_BASE}/videos/${currentVideo.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category })
    });
    currentVideo.category = category;
    loadVideos(); // Refresh grid to show update
  } catch (err) {
    console.error('Update failed', err);
  }
}

async function submitFeedback() {
  if (!currentVideo) return;
  const category = editCategory.value;
  const note = aiStatus.textContent || '';
  
  feedbackBtn.disabled = true;
  const originalText = feedbackBtn.textContent;
  feedbackBtn.textContent = '提交中...';
  
  try {
    const resp = await fetch(`${API_BASE}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoId: currentVideo.id, category, note })
    });
    if (!resp.ok) throw new Error('反馈提交失败');
    const data = await resp.json();
    currentVideo.category = data.item.category;
    aiStatus.textContent = '已记录反馈，AI 将不再修改此视频';
    if (data.feedback?.summary) {
      currentVideo.summary = data.feedback.summary;
      summaryInput.value = data.feedback.summary;
    }
    loadVideos();
  } catch (err) {
    console.error(err);
    alert('提交反馈失败，请稍后重试');
  } finally {
    feedbackBtn.disabled = false;
    feedbackBtn.textContent = originalText;
  }
}

async function uploadThumbnail() {
  if (!currentVideo || !thumbUpload.files[0]) return;
  
  const formData = new FormData();
  formData.append('thumbnail', thumbUpload.files[0]);
  
  try {
    const resp = await fetch(`${API_BASE}/videos/${currentVideo.id}/thumbnail`, {
      method: 'POST',
      body: formData
    });
    if (resp.ok) {
      const data = await resp.json();
      currentVideo.thumbnail = data.item.thumbnail;
      loadVideos();
      // Refresh preview if needed
    }
  } catch (err) {
    console.error('Upload failed', err);
  }
  thumbUpload.value = ''; // Reset
}

async function renameFile() {
  if (!currentVideo) return;
  const newName = renameInput.value.trim();
  if (!newName) return alert('请输入新文件名');
  
  renameBtn.disabled = true;
  const original = renameBtn.textContent;
  renameBtn.textContent = '重命名中...';
  
  try {
    const resp = await fetch(`${API_BASE}/videos/${currentVideo.id}/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newName })
    });
    if (!resp.ok) throw new Error('重命名失败');
    const data = await resp.json();
    currentVideo.id = data.newId;
    currentVideo.title = data.title;
    currentVideo.path = data.path;
    modalTitle.textContent = data.title;
    fileInfo.textContent = `路径: ${data.path}`;
    loadVideos();
  } catch (err) {
    console.error(err);
    alert('重命名失败，请重试');
  } finally {
    renameBtn.disabled = false;
    renameBtn.textContent = original;
  }
}

async function runAiClassification() {
  if (!currentVideo) return;
  
  aiStatus.textContent = '分析中...';
  reclassifyBtn.disabled = true;
  
  try {
    // 先刷新分类列表确保使用最新分类
    await fetchCategories();
    
    const resp = await fetch(`${API_BASE}/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        videoId: currentVideo.id  // 后端会自动抓取视频前中后帧进行分类
      }),
      cache: 'no-store'
    });
    
    const data = await resp.json();
    if (data.classification) {
      aiStatus.textContent = `建议分类: ${data.classification.category} (${data.classification.reason})`;
      // Auto-select the suggested category and update
      if (allCategories.includes(data.classification.category)) {
        editCategory.value = data.classification.category;
        currentVideo.category = data.classification.category;
        loadVideos(); // 刷新列表显示更新
      }
      if (data.classification.summary) {
        currentVideo.summary = data.classification.summary;
        summaryInput.value = data.classification.summary;
      }
    }
  } catch (err) {
    console.error(err);
    aiStatus.textContent = '分析失败';
  } finally {
    reclassifyBtn.disabled = false;
  }
}

// --- Batch AI Classification ---

async function runBatchAiClassification() {
  // 获取当前筛选后的所有视频
  const q = searchInput.value.trim();
  const category = categorySelect.value;
  const params = new URLSearchParams();
  if (q) params.append('q', q);
  if (category) params.append('category', category);
  
  let videosToProcess = [];
  try {
    const resp = await fetch(`${API_BASE}/videos?${params.toString()}`);
    const data = await resp.json();
    videosToProcess = (data.items || []).filter(v => v.thumbnail);
  } catch (err) {
    alert('获取视频列表失败');
    return;
  }
  
  if (!videosToProcess.length) {
    alert('没有可分类的视频');
    return;
  }
  
  const confirmMsg = `将对 ${videosToProcess.length} 个视频进行 AI 重新分类，是否继续？`;
  if (!confirm(confirmMsg)) return;
  
  batchAiBtn.disabled = true;
  batchAiBtn.textContent = `分类中 (0/${videosToProcess.length})`;
  
  await fetchCategories(); // 确保使用最新分类
  
  let successCount = 0;
  let failCount = 0;
  
  for (let i = 0; i < videosToProcess.length; i++) {
    const video = videosToProcess[i];
    batchAiBtn.textContent = `分类中 (${i + 1}/${videosToProcess.length})`;
    
    try {
      const resp = await fetch(`${API_BASE}/classify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          videoId: video.id
        }),
        cache: 'no-store'
      });
      
      const data = await resp.json();
      if (data.classification && data.classification.category) {
        successCount++;
        console.log(`✓ ${video.title} -> ${data.classification.category}`);
      } else {
        failCount++;
      }
    } catch (err) {
      console.error(`分类失败: ${video.title}`, err);
      failCount++;
    }
    
    // 稍微延迟避免请求过快
    await new Promise(r => setTimeout(r, 500));
  }
  
  batchAiBtn.disabled = false;
  batchAiBtn.textContent = 'AI 重新分类';
  
  alert(`分类完成！\n成功: ${successCount}\n失败: ${failCount}`);
  loadVideos(); // 刷新列表
}

// --- Category Management ---

async function addCategory() {
  const name = newCategoryInput.value.trim();
  if (!name) return;
  
  try {
    const resp = await fetch(`${API_BASE}/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const data = await resp.json();
    allCategories = data.items;
    renderCategoryOptions();
    renderSettingsCategories();
    newCategoryInput.value = '';
  } catch (err) {
    console.error(err);
  }
}

window.deleteCategory = async function(name) {
  if (!confirm(`Delete category "${name}"?`)) return;
  
  try {
    const resp = await fetch(`${API_BASE}/categories/${name}`, {
      method: 'DELETE'
    });
    const data = await resp.json();
    allCategories = data.items;
    renderCategoryOptions();
    renderSettingsCategories();
  } catch (err) {
    console.error(err);
  }
};

// --- Utils ---
function getBackendOrigin() {
  try {
    const url = new URL(API_BASE, window.location.href);
    // 去掉末尾的 /api，得到后端根地址
    url.pathname = url.pathname.replace(/\/api\/?$/, '/');
    return url.origin;
  } catch (_err) {
    return window.location.origin;
  }
}

function rewriteToBackend(url) {
  if (!url) return url;
  try {
    const backendOrigin = getBackendOrigin();
    const backend = new URL(backendOrigin);
    const parsed = new URL(url, backendOrigin);
    const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
    if (isLocalHost) {
      parsed.protocol = backend.protocol;
      parsed.hostname = backend.hostname;
      parsed.port = backend.port;
    }
    return parsed.toString();
  } catch (_err) {
    return url;
  }
}

function normalizeMediaUrls(item) {
  if (!item || typeof item !== 'object') return item;
  const patched = { ...item };
  patched.thumbnail = rewriteToBackend(patched.thumbnail);
  patched.path = rewriteToBackend(patched.path);
  return patched;
}

function rotateCurrentVideo() {
  const video = playerContainer.querySelector('video.preview-main');
  if (!video) return;
  currentRotation = (currentRotation + 90) % 360;
  video.style.transform = `rotate(${currentRotation}deg)`;
}

function showHoverSummary(card, summary) {
  if (!summary) return;
  const rect = card.getBoundingClientRect();
  hoverSummaryBubble.textContent = summary;
  hoverSummaryBubble.classList.add('visible');
  const bubbleRect = hoverSummaryBubble.getBoundingClientRect();
  const x = rect.right + 12;
  const y = rect.top + window.scrollY + rect.height / 2 - bubbleRect.height / 2;
  hoverSummaryBubble.style.left = `${x}px`;
  hoverSummaryBubble.style.top = `${y}px`;
}

function hideHoverSummary() {
  hoverSummaryBubble.classList.remove('visible');
}

function ensureMediaReady(media) {
  return new Promise((resolve, reject) => {
    if (media.tagName === 'VIDEO') {
      if (media.readyState >= 2) return resolve();
      const onCanPlay = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('视频加载失败'));
      };
      const cleanup = () => {
        media.removeEventListener('canplay', onCanPlay);
        media.removeEventListener('error', onError);
      };
      media.addEventListener('canplay', onCanPlay);
      media.addEventListener('error', onError);
    } else if (media.complete || media.naturalWidth) {
      resolve();
    } else {
      media.onload = () => resolve();
      media.onerror = () => reject(new Error('图片加载失败'));
    }
  });
}

async function summarizeCurrentFrame() {
  if (!currentVideo) return;
  const media = playerContainer.querySelector('video.preview-main') || playerContainer.querySelector('video') || playerContainer.querySelector('img');
  if (!media) {
    alert('未找到可用的媒体预览');
    return;
  }

  try {
    await ensureMediaReady(media);
  } catch (err) {
    alert(err.message || '媒体加载失败');
    return;
  }

  const canvas = document.createElement('canvas');
  const width = media.videoWidth || media.naturalWidth || media.clientWidth;
  const height = media.videoHeight || media.naturalHeight || media.clientHeight;
  if (!width || !height) {
    alert('无法获取媒体尺寸，请稍后重试');
    return;
  }
  // 降采样避免 payload 过大
  const maxDim = 720;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(media, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

  summarizeBtn.disabled = true;
  summarizeBtn.textContent = '生成中...';
  try {
    const resp = await fetch(`${API_BASE}/videos/${currentVideo.id}/summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: dataUrl, filename: currentVideo.title })
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.details || '生成简介失败');
    }
    summaryInput.value = data.summary || '';
    currentVideo.summary = data.summary || '';
  } catch (err) {
    console.error(err);
    alert(`生成简介失败：${err.message}`);
  } finally {
    summarizeBtn.disabled = false;
    summarizeBtn.textContent = '一键总结';
  }
}

async function saveSummaryText() {
  if (!currentVideo) return;
  const summary = summaryInput.value.trim();
  saveSummaryBtn.disabled = true;
  const original = saveSummaryBtn.textContent;
  saveSummaryBtn.textContent = '保存中...';
  try {
    const resp = await fetch(`${API_BASE}/videos/${currentVideo.id}/summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary, filename: currentVideo.title })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.details || '保存失败');
    currentVideo.summary = data.summary || summary;
    
    // 刷新主页卡片显示
    updateCardSummary(currentVideo.id, currentVideo.summary);
    
    saveSummaryBtn.textContent = '已保存 ✓';
    setTimeout(() => {
      saveSummaryBtn.textContent = original;
    }, 1500);
  } catch (err) {
    console.error(err);
    alert('保存简介失败，请重试');
    saveSummaryBtn.textContent = original;
  } finally {
    saveSummaryBtn.disabled = false;
  }
}

// 更新主页卡片的简介显示
function updateCardSummary(videoId, summary) {
  const card = document.querySelector(`.video-card[data-id="${videoId}"]`);
  if (card) {
    let summaryEl = card.querySelector('.card-summary');
    if (summaryEl) {
      summaryEl.textContent = summary || '暂无简介';
    }
  }
}

// 更新锁定状态 UI
function updateLockStatusUI(item) {
  if (item.lockedByFeedback) {
    aiStatus.innerHTML = `
      <span style="color: #4ade80;">🔒 已锁定 - AI 不再修改此视频</span>
      <button id="unlockBtn" class="pill-btn" style="margin-left: 10px; background: #ef4444;">解锁</button>
    `;
    feedbackBtn.disabled = true;
    reclassifyBtn.disabled = true;
    
    // 绑定解锁按钮
    document.getElementById('unlockBtn').addEventListener('click', unlockVideo);
  } else {
    aiStatus.innerHTML = `<span style="color: #94a3b8;">🔓 未锁定 - AI 可自动分类</span>`;
    feedbackBtn.disabled = false;
    reclassifyBtn.disabled = false;
  }
}

// 解锁视频
async function unlockVideo() {
  if (!currentVideo) return;
  
  if (!confirm('确定要解锁此视频吗？解锁后 AI 将可以重新分类此视频。')) {
    return;
  }
  
  try {
    const resp = await fetch(`${API_BASE}/videos/${currentVideo.id}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    
    if (!resp.ok) {
      throw new Error('解锁失败');
    }
    
    currentVideo.lockedByFeedback = false;
    updateLockStatusUI(currentVideo);
    
    // 更新主页卡片显示
    updateCardLockStatus(currentVideo.id, false);
    
    alert('已解锁，AI 现在可以重新分析此视频');
  } catch (err) {
    console.error(err);
    alert('解锁失败，请重试');
  }
}

// 更新主页卡片的锁定状态
function updateCardLockStatus(videoId, isLocked) {
  const card = document.querySelector(`.video-card[data-id="${videoId}"]`);
  if (card) {
    const lockEl = card.querySelector('.lock-status');
    if (lockEl) {
      lockEl.textContent = isLocked ? '🔒 已锁定' : '🔓 未锁定';
      lockEl.className = `lock-status ${isLocked ? 'locked' : 'unlocked'}`;
    }
  }
}

function openModal(id) {
  document.getElementById(id).classList.add('active');
}

window.closeModal = function(id) {
  document.getElementById(id).classList.remove('active');
  if (id === 'previewModal') {
    // Stop video
    playerContainer.innerHTML = '';
  }
};

function debounce(func, wait) {
  let timeout;
  return function(...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func.apply(this, args), wait);
  };
}

// --- Novel Logic ---

function switchView(view) {
  currentView = view; // 记录当前视图
  
  if (view === 'videos') {
    navVideos.classList.add('active');
    navNovels.classList.remove('active');
    videoGrid.style.display = 'grid';
    novelGrid.style.display = 'none';
    
    // Show video toolbar items
    document.getElementById('search').style.display = 'block';
    document.getElementById('category').style.display = 'block';
    document.getElementById('refreshBtn').style.display = 'block';
    document.getElementById('batchAiBtn').style.display = 'block';
    document.getElementById('refreshNovelsBtn').style.display = 'none';
    document.querySelector('.toolbar').style.display = 'flex';
  } else {
    navVideos.classList.remove('active');
    navNovels.classList.add('active');
    videoGrid.style.display = 'none';
    novelGrid.style.display = 'grid';
    
    // Show novel toolbar items
    document.getElementById('search').style.display = 'none';
    document.getElementById('category').style.display = 'none';
    document.getElementById('refreshBtn').style.display = 'none';
    document.getElementById('batchAiBtn').style.display = 'none';
    document.getElementById('refreshNovelsBtn').style.display = 'block';
    document.querySelector('.toolbar').style.display = 'flex';
    
    loadNovels();
  }
}

async function loadNovels() {
  novelGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--text-secondary);">加载中...</div>';
  try {
    const resp = await fetch(`${API_BASE}/novels`);
    const data = await resp.json();
    renderNovels(data.items || []);
  } catch (err) {
    console.error('Failed to load novels', err);
    novelGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--danger);">加载失败</div>';
  }
}

function renderNovels(novels) {
  novelGrid.innerHTML = '';
  if (novels.length === 0) {
    novelGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--text-secondary);">暂无小说</div>';
    return;
  }

  novels.forEach((novel, index) => {
    const card = document.createElement('div');
    card.className = 'novel-card';
    card.style.animationDelay = `${index * 0.05}s`;
    
    card.innerHTML = `
      <div class="novel-preview">
        <div style="opacity: 0.5; font-size: 10px;">预览内容加载中...</div>
      </div>
      <div class="novel-info">
        <div class="novel-title" title="${novel.name}">${novel.name}</div>
        <div class="novel-meta">${novel.type.toUpperCase()}</div>
      </div>
    `;
    
    card.onclick = () => openNovel(novel);
    novelGrid.appendChild(card);

    // Lazy load preview text
    fetch(`${API_BASE}/novels/${encodeURIComponent(novel.name)}`)
      .then(res => res.json())
      .then(data => {
        if (data.content) {
          let preview = '';
          if (data.type === 'html') {
            // Strip HTML tags for preview
            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = data.content;
            preview = tempDiv.innerText.slice(0, 200) + '...';
          } else {
            preview = data.content.slice(0, 200) + '...';
          }
          card.querySelector('.novel-preview').innerText = preview;
        }
      })
      .catch(() => {});
  });
}

async function openNovel(novel) {
  readerTitle.innerText = novel.name;
  readerBody.innerHTML = '<div style="text-align: center; padding: 40px;">加载中...</div>';
  readerSummary.innerText = '正在生成简介...';
  openModal('readerModal');
  
  // Load content
  try {
    const resp = await fetch(`${API_BASE}/novels/${encodeURIComponent(novel.name)}`);
    const data = await resp.json();
    if (data.content) {
      // Always treat as text for consistent styling, even if source was RTF/HTML
      // The backend now converts RTF to TXT, so data.type should be 'text'
      // But if we still get HTML for some reason, strip it or render as text
      if (data.type === 'html') {
         // If backend sends HTML, we might want to strip tags to enforce our styling
         // Or just trust the backend to send text as requested
         const tempDiv = document.createElement('div');
         tempDiv.innerHTML = data.content;
         readerBody.innerText = tempDiv.innerText;
      } else {
        readerBody.innerText = data.content;
      }
    } else {
      readerBody.innerText = '无法读取内容';
    }
  } catch (err) {
    readerBody.innerText = '加载失败';
  }

  // Generate Summary
  fetchNovelSummary(novel.name);
}

async function fetchNovelSummary(filename, forceRefresh = false) {
  if (forceRefresh) {
    readerSummary.innerHTML = '<div style="opacity:0.6;">正在重新生成简介...</div>';
  }
  
  try {
    const resp = await fetch(`${API_BASE}/novels/summarize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, forceRefresh })
    });
    const data = await resp.json();
    const summaryText = data.summary;
    if (summaryText && summaryText !== 'AI 未返回内容') {
      // Use marked to render Markdown
      readerSummary.innerHTML = marked.parse(summaryText);
    } else {
      readerSummary.innerText = 'AI 未返回内容，请检查 API Key/模型后重试';
    }
  } catch (err) {
    readerSummary.innerText = '简介生成失败';
  }
}

function regenerateNovelSummary() {
  const title = readerTitle.innerText;
  if (!title || title === '小说标题') return;
  regenSummaryBtn.disabled = true;
  const prevLabel = regenSummaryBtn.innerHTML;
  regenSummaryBtn.innerHTML = '<span style="opacity:0.8;">生成中...</span>';
  fetchNovelSummary(title, true)
    .finally(() => {
      regenSummaryBtn.disabled = false;
      regenSummaryBtn.innerHTML = prevLabel;
      // 将滚动条重置到顶部，方便查看最新内容
      readerSummary.scrollTop = 0;
    });
}

async function fixAllThumbnails() {
  const statusEl = document.getElementById('fixThumbnailsStatus');
  const btn = document.getElementById('fixThumbnailsBtn');
  
  btn.disabled = true;
  statusEl.innerText = '正在修复缩略图，请稍候...';
  
  try {
    const resp = await fetch(`${API_BASE}/fix-thumbnails`, {
      method: 'POST'
    });
    const data = await resp.json();
    if (data.ok) {
      statusEl.innerText = `修复完成！成功: ${data.success}, 失败: ${data.failed}`;
      // Reload videos to show new thumbnails
      await loadVideos();
    } else {
      statusEl.innerText = '修复失败: ' + (data.error || '未知错误');
    }
  } catch (err) {
    statusEl.innerText = '请求失败: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}

// --- 配置管理 ---

async function loadConfig() {
  try {
    const resp = await fetch(`${API_BASE}/config`);
    if (!resp.ok) throw new Error('无法加载配置');
    const data = await resp.json();
    
    if (configApiKey) configApiKey.value = data.grokApiKey || '';
    if (configApiBase) configApiBase.value = data.grokApiBase || '';
    if (configModel) configModel.value = data.grokModel || '';
    if (configNovelModel) configNovelModel.value = data.novelSummaryModel || '';
    
    // 更新状态指示
    if (configStatus) {
      if (data.hasApiKey) {
        configStatus.innerHTML = '<span style="color: var(--success);">✓ API Key 已配置</span>';
      } else {
        configStatus.innerHTML = '<span style="color: var(--text-secondary);">未配置 API Key，AI 功能不可用</span>';
      }
    }
  } catch (err) {
    console.warn('加载配置失败:', err);
  }
}

async function saveConfig() {
  if (!configStatus) return;
  
  const config = {
    grokApiKey: configApiKey?.value || undefined,
    grokApiBase: configApiBase?.value || undefined,
    grokModel: configModel?.value || undefined,
    novelSummaryModel: configNovelModel?.value || undefined
  };
  
  // 移除空值
  Object.keys(config).forEach(k => {
    if (config[k] === undefined || config[k] === '') delete config[k];
  });
  
  configStatus.innerHTML = '<span style="color: var(--text-secondary);">保存中...</span>';
  
  try {
    const resp = await fetch(`${API_BASE}/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config)
    });
    
    if (!resp.ok) throw new Error('保存失败');
    
    const data = await resp.json();
    if (data.ok) {
      configStatus.innerHTML = '<span style="color: var(--success);">✓ 配置已保存</span>';
      // 刷新配置显示
      setTimeout(() => loadConfig(), 1500);
    } else {
      throw new Error(data.error || '未知错误');
    }
  } catch (err) {
    configStatus.innerHTML = `<span style="color: var(--danger);">保存失败: ${err.message}</span>`;
  }
}

async function testConfig() {
  if (!configStatus) return;
  
  configStatus.innerHTML = '<span style="color: var(--text-secondary);">测试连接中...</span>';
  
  try {
    const resp = await fetch(`${API_BASE}/config/test`, { method: 'POST' });
    const data = await resp.json();
    
    if (data.ok) {
      configStatus.innerHTML = '<span style="color: var(--success);">✓ 连接成功！</span>';
    } else {
      configStatus.innerHTML = `<span style="color: var(--danger);">连接失败: ${data.error}</span>`;
    }
  } catch (err) {
    configStatus.innerHTML = `<span style="color: var(--danger);">请求失败: ${err.message}</span>`;
  }
}

// ==================== 文件上传功能 ====================

// 上传状态管理
const uploadQueue = [];
let isUploading = false;
let isPaused = false;
let currentView = 'videos'; // 'videos' or 'novels'

// 打开上传模态框
function openUploadModal() {
  // 根据当前视图自动设置文件类型
  if (currentView === 'novels') {
    uploadFileType.value = 'novel';
  } else {
    uploadFileType.value = 'video';
  }
  
  // 填充分类选项
  uploadCategory.innerHTML = '';
  allCategories.forEach(cat => {
    const option = document.createElement('option');
    option.value = cat;
    option.textContent = cat;
    uploadCategory.appendChild(option);
  });
  
  // 根据文件类型显示/隐藏分类选择
  handleFileTypeChange();
  
  // 清空文件列表
  uploadFileList.innerHTML = '';
  uploadQueue.length = 0;
  
  // 重置按钮状态
  startUploadBtn.disabled = true;
  pauseUploadBtn.disabled = true;
  cancelUploadBtn.disabled = true;
  
  openModal('uploadModal');
}

// 处理文件类型改变
function handleFileTypeChange() {
  const fileType = uploadFileType.value;
  
  // 小说类型不需要分类
  if (fileType === 'novel') {
    uploadCategoryGroup.style.display = 'none';
  } else {
    uploadCategoryGroup.style.display = 'block';
  }
  
  // 更新文件输入框的accept属性
  const acceptMap = {
    video: '.mp4,.mov,.mkv,.avi,.webm',
    image: '.jpg,.jpeg,.png,.webp,.gif',
    novel: '.txt,.md,.rtf'
  };
  
  if (uploadFileInput) {
    uploadFileInput.accept = acceptMap[fileType] || '*/*';
  }
}

// 文件选择处理
function handleFileSelection(e) {
  const files = Array.from(e.target.files);
  
  if (files.length === 0) {
    startUploadBtn.disabled = true;
    return;
  }
  
  // 验证文件类型
  const fileType = uploadFileType.value;
  const validExtensions = {
    video: ['.mp4', '.mov', '.mkv', '.avi', '.webm'],
    image: ['.jpg', '.jpeg', '.png', '.webp', '.gif'],
    novel: ['.txt', '.md', '.rtf']
  };
  
  const validExts = validExtensions[fileType] || [];
  
  files.forEach(file => {
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    
    if (!validExts.includes(ext)) {
      alert(`文件 ${file.name} 的格式不支持 (${fileType})`);
      return;
    }
    
    // 添加到上传队列
    const uploadItem = {
      id: Date.now() + Math.random(),
      file,
      fileType,
      category: uploadCategory.value,
      status: 'pending', // pending, uploading, paused, completed, failed
      progress: 0,
      uploadId: null,
      uploadedChunks: new Set()
    };
    
    uploadQueue.push(uploadItem);
    renderUploadItem(uploadItem);
  });
  
  startUploadBtn.disabled = false;
}

// 渲染上传项目
function renderUploadItem(item) {
  const div = document.createElement('div');
  div.className = 'upload-item';
  div.id = `upload-item-${item.id}`;
  div.innerHTML = `
    <div class="upload-item-header">
      <span class="upload-item-name">${item.file.name}</span>
      <span class="upload-item-size">${formatFileSize(item.file.size)}</span>
    </div>
    <div class="upload-progress-bar">
      <div class="upload-progress-fill" style="width: 0%"></div>
    </div>
    <div class="upload-item-footer">
      <span class="upload-item-status">等待上传</span>
      <span class="upload-item-percentage">0%</span>
    </div>
  `;
  uploadFileList.appendChild(div);
}

// 更新上传项目状态
function updateUploadItem(item) {
  const div = document.getElementById(`upload-item-${item.id}`);
  if (!div) return;
  
  const progressFill = div.querySelector('.upload-progress-fill');
  const statusSpan = div.querySelector('.upload-item-status');
  const percentageSpan = div.querySelector('.upload-item-percentage');
  
  progressFill.style.width = `${item.progress}%`;
  percentageSpan.textContent = `${item.progress.toFixed(1)}%`;
  
  const statusTexts = {
    pending: '等待上传',
    uploading: '上传中...',
    paused: '已暂停',
    completed: '✓ 完成',
    failed: '✗ 失败'
  };
  
  statusSpan.textContent = statusTexts[item.status] || item.status;
  
  // 根据状态设置颜色
  if (item.status === 'completed') {
    progressFill.style.background = 'var(--success)';
    statusSpan.style.color = 'var(--success)';
  } else if (item.status === 'failed') {
    progressFill.style.background = 'var(--danger)';
    statusSpan.style.color = 'var(--danger)';
  } else if (item.status === 'paused') {
    statusSpan.style.color = 'var(--warning)';
  }
}

// 开始上传
async function startUpload() {
  if (uploadQueue.length === 0) return;
  
  isUploading = true;
  isPaused = false;
  
  startUploadBtn.disabled = true;
  pauseUploadBtn.disabled = false;
  cancelUploadBtn.disabled = false;
  
  // 并发上传（最多3个文件同时上传）
  const concurrency = 3;
  const promises = [];
  
  for (let i = 0; i < Math.min(concurrency, uploadQueue.length); i++) {
    promises.push(uploadWorker());
  }
  
  await Promise.all(promises);
  
  isUploading = false;
  startUploadBtn.disabled = false;
  pauseUploadBtn.disabled = true;
  cancelUploadBtn.disabled = true;
  
  // 上传完成后刷新列表
  const hasCompleted = uploadQueue.some(item => item.status === 'completed');
  if (hasCompleted) {
    setTimeout(() => {
      // 根据上传的文件类型刷新对应的列表
      const hasNovel = uploadQueue.some(item => item.fileType === 'novel' && item.status === 'completed');
      const hasMedia = uploadQueue.some(item => (item.fileType === 'video' || item.fileType === 'image') && item.status === 'completed');
      
      if (hasMedia) {
        loadVideos();
      }
      if (hasNovel) {
        loadNovels();
      }
      
      if (uploadQueue.every(item => item.status === 'completed')) {
        alert('所有文件上传完成！');
        closeModal('uploadModal');
      }
    }, 1000);
  }
}

// 上传工作线程
async function uploadWorker() {
  while (isUploading) {
    if (isPaused) {
      await new Promise(resolve => setTimeout(resolve, 500));
      continue;
    }
    
    // 获取下一个待上传的项目
    const item = uploadQueue.find(i => i.status === 'pending' || i.status === 'paused');
    if (!item) break;
    
    item.status = 'uploading';
    updateUploadItem(item);
    
    try {
      await uploadFile(item);
      item.status = 'completed';
      item.progress = 100;
    } catch (err) {
      console.error('上传失败', err);
      item.status = 'failed';
    }
    
    updateUploadItem(item);
  }
}

// 上传单个文件（分片上传）
async function uploadFile(item) {
  const CHUNK_SIZE = 1024 * 1024; // 1MB per chunk
  const totalChunks = Math.ceil(item.file.size / CHUNK_SIZE);
  
  // 初始化上传
  if (!item.uploadId) {
    const initPayload = {
      filename: item.file.name,
      totalChunks,
      fileType: item.fileType
    };
    
    // 只有视频和图片需要分类
    if (item.fileType !== 'novel') {
      initPayload.category = item.category;
    }
    
    const initResp = await fetch(`${API_BASE}/upload/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(initPayload)
    });
    
    if (!initResp.ok) {
      throw new Error('初始化上传失败');
    }
    
    const initResult = await initResp.json();
    item.uploadId = initResult.uploadId;
  }
  
  // 上传分片（并发上传多个分片以提高速度）
  const concurrentChunks = 3; // 每个文件并发上传3个分片
  
  for (let start = 0; start < totalChunks; start += concurrentChunks) {
    if (isPaused || !isUploading) {
      throw new Error('上传已暂停');
    }
    
    const end = Math.min(start + concurrentChunks, totalChunks);
    const chunkPromises = [];
    
    for (let i = start; i < end; i++) {
      // 跳过已上传的分片
      if (item.uploadedChunks.has(i)) continue;
      
      const chunkStart = i * CHUNK_SIZE;
      const chunkEnd = Math.min(chunkStart + CHUNK_SIZE, item.file.size);
      const chunk = item.file.slice(chunkStart, chunkEnd);
      
      chunkPromises.push(uploadChunk(item, i, chunk));
    }
    
    await Promise.all(chunkPromises);
    
    // 更新进度
    item.progress = (item.uploadedChunks.size / totalChunks) * 100;
    updateUploadItem(item);
  }
  
  // 完成上传（合并分片）
  const completeResp = await fetch(`${API_BASE}/upload/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uploadId: item.uploadId })
  });
  
  if (!completeResp.ok) {
    throw new Error('完成上传失败');
  }
  
  const completeData = await completeResp.json();
  console.log('上传完成', completeData);
}

// 上传单个分片
async function uploadChunk(item, chunkIndex, chunkBlob) {
  const formData = new FormData();
  formData.append('chunk', chunkBlob);
  formData.append('uploadId', item.uploadId);
  formData.append('chunkIndex', chunkIndex);
  
  const resp = await fetch(`${API_BASE}/upload/chunk`, {
    method: 'POST',
    body: formData
  });
  
  if (!resp.ok) {
    throw new Error(`分片 ${chunkIndex} 上传失败`);
  }
  
  const data = await resp.json();
  item.uploadedChunks.add(chunkIndex);
  
  return data;
}

// 暂停上传
function pauseUpload() {
  isPaused = true;
  uploadQueue.forEach(item => {
    if (item.status === 'uploading') {
      item.status = 'paused';
      updateUploadItem(item);
    }
  });
  
  pauseUploadBtn.disabled = true;
  startUploadBtn.disabled = false;
}

// 取消上传
async function cancelUpload() {
  if (!confirm('确定要取消所有上传吗？')) return;
  
  isUploading = false;
  isPaused = false;
  
  // 取消所有上传中的项目
  for (const item of uploadQueue) {
    if (item.uploadId && item.status !== 'completed') {
      try {
        await fetch(`${API_BASE}/upload/${item.uploadId}`, { method: 'DELETE' });
      } catch (err) {
        console.error('取消上传失败', err);
      }
    }
  }
  
  uploadQueue.length = 0;
  uploadFileList.innerHTML = '';
  
  startUploadBtn.disabled = true;
  pauseUploadBtn.disabled = true;
  cancelUploadBtn.disabled = true;
  
  closeModal('uploadModal');
}

// 格式化文件大小
function formatFileSize(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return (bytes / Math.pow(k, i)).toFixed(2) + ' ' + sizes[i];
}

function toggleFitMode() {
  const video = document.getElementById('streamVideo');
  if (!video) return;
  
  if (video.style.objectFit === 'cover') {
    video.style.objectFit = 'contain';
    fitModeBtn.textContent = '填充模式';
  } else {
    video.style.objectFit = 'cover';
    fitModeBtn.textContent = '完整模式';
  }
}

// --- Stream Mode ---

async function enterStreamMode(startIndex = 0) {
  if (!cachedVideos.length) {
    await loadVideos();
  }
  
  let list = (cachedVideos || []).filter(isVideoItem);
  if (!list.length) {
    alert('暂无视频可播放');
    return;
  }

  // Randomize order but keep selected video first
  const targetItem = cachedVideos[startIndex];
  let newIndex = 0;

  if (targetItem && isVideoItem(targetItem)) {
    const others = list.filter(v => v.id !== targetItem.id);
    // Shuffle others
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [others[i], others[j]] = [others[j], others[i]];
    }
    list = [targetItem, ...others];
    newIndex = 0;
  } else {
    // Just shuffle all
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    newIndex = 0;
  }
  
  streamState.list = list;
  streamState.index = newIndex;
  
  openStreamOverlay();
  await playStreamAtIndex(streamState.index);
}

function openStreamOverlay() {
  if (!videoStreamModal) return;
  videoStreamModal.classList.add('active');
  document.body.style.overflow = 'hidden';
  streamState.isOpen = true;
}

function closeStreamMode() {
  if (!videoStreamModal) return;
  videoStreamModal.classList.remove('active');
  document.body.style.overflow = '';
  streamState.isOpen = false;
  cancelStreamPress();
  if (streamVideo) {
    streamVideo.pause();
    streamVideo.removeAttribute('src');
    streamVideo.load();
  }
}

async function playStreamAtIndex(idx) {
  if (!streamVideo || !streamState.list.length) return;
  const item = streamState.list[idx];
  if (!item) return;
  
  streamIndex.textContent = `${idx + 1} / ${streamState.list.length}`;
  streamCategory.textContent = item.category || '未分类';
  streamTitle.textContent = item.title || '未命名';
  streamSummary.textContent = item.summary || '暂无简介';
  streamProgressFill.style.width = '0%';
  streamVideoFrame?.classList.remove('paused');
  
  streamVideo.pause();
  streamVideo.playbackRate = 1;
  streamVideo.src = `${API_BASE}/stream/${item.id}`;
  streamVideo.poster = item.thumbnail || '';
  streamPlayPause.textContent = '暂停';
  
  try {
    await streamVideo.play();
  } catch (_err) {
    // 自动播放失败时显示播放按钮
    streamPlayPause.textContent = '播放';
    streamVideoFrame?.classList.add('paused');
  }
}

function updateStreamProgress() {
  if (isDraggingProgress) return; // Don't update while dragging
  if (!streamVideo || !streamVideo.duration) return;
  const progress = (streamVideo.currentTime / streamVideo.duration) * 100;
  streamProgressFill.style.width = `${progress}%`;
}

function toggleStreamPlay() {
  if (!streamVideo) return;
  if (streamVideo.paused) {
    streamVideo.play().catch(() => {});
    streamPlayPause.textContent = '暂停';
    streamVideoFrame?.classList.remove('paused');
  } else {
    streamVideo.pause();
    streamPlayPause.textContent = '播放';
    streamVideoFrame?.classList.add('paused');
  }
}

let fastForwardTimer = null;
let fastForwardActive = false;

function handleStreamPressStart(e) {
  if (!streamState.isOpen || !streamVideo) return;
  e.preventDefault();
  cancelStreamPress();
  fastForwardTimer = setTimeout(() => {
    fastForwardActive = true;
    streamVideo.playbackRate = 2.5;
    streamVideo.classList.add('fast-forwarding');
  }, 260);
}

let lastTapTime = 0;

function handleStreamPressEnd() {
  if (!streamState.isOpen || !streamVideo) return;
  if (fastForwardActive) {
    streamVideo.playbackRate = 1;
    streamVideo.classList.remove('fast-forwarding');
    fastForwardActive = false;
  } else {
    // Double tap detection
    const now = Date.now();
    if (now - lastTapTime < 300) {
      toggleStreamPlay();
      lastTapTime = 0;
    } else {
      lastTapTime = now;
    }
  }
  clearTimeout(fastForwardTimer);
  fastForwardTimer = null;
}

function cancelStreamPress() {
  clearTimeout(fastForwardTimer);
  fastForwardTimer = null;
  if (fastForwardActive && streamVideo) {
    streamVideo.playbackRate = 1;
    streamVideo.classList.remove('fast-forwarding');
    fastForwardActive = false;
  }
}

function changeStreamVideo(step) {
  if (!streamState.list.length) return;
  streamState.index = (streamState.index + step + streamState.list.length) % streamState.list.length;
  playStreamAtIndex(streamState.index);
}

let swipeStartY = null;
let swipeCooldown = false;

function handleStreamTouchStart(e) {
  if (!streamState.isOpen) return;
  swipeStartY = e.touches?.[0]?.clientY ?? null;
}

function handleStreamTouchEnd(e) {
  if (!streamState.isOpen || swipeStartY === null || swipeCooldown) return;
  const endY = e.changedTouches?.[0]?.clientY ?? swipeStartY;
  const delta = endY - swipeStartY;
  swipeStartY = null;
  if (Math.abs(delta) < 60) return;
  swipeCooldown = true;
  changeStreamVideo(delta > 0 ? -1 : 1);
  setTimeout(() => { swipeCooldown = false; }, 400);
}

function handleStreamSwipe(e) {
  if (!streamState.isOpen || swipeStartY === null || swipeCooldown) return;
  // Optional: add visual feedback during swipe
}

function handleStreamWheel(e) {
  if (!streamState.isOpen) return;
  if (Math.abs(e.deltaY) < 30 || swipeCooldown) return;
  e.preventDefault();
  swipeCooldown = true;
  changeStreamVideo(e.deltaY > 0 ? 1 : -1);
  setTimeout(() => { swipeCooldown = false; }, 400);
}

// --- Stream Progress Dragging ---
let isDraggingProgress = false;

function setupStreamProgress() {
  const progressContainer = document.querySelector('.stream-progress');
  if (!progressContainer) return;

  const handleDrag = (e) => {
    if (!streamVideo || !streamVideo.duration) return;
    const rect = progressContainer.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const pos = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    streamVideo.currentTime = pos * streamVideo.duration;
    updateStreamProgress();
  };

  progressContainer.addEventListener('mousedown', (e) => {
    isDraggingProgress = true;
    handleDrag(e);
  });
  
  progressContainer.addEventListener('touchstart', (e) => {
    isDraggingProgress = true;
    handleDrag(e);
  }, { passive: false });

  window.addEventListener('mousemove', (e) => {
    if (isDraggingProgress) {
      e.preventDefault();
      handleDrag(e);
    }
  });
  
  window.addEventListener('touchmove', (e) => {
    if (isDraggingProgress) {
      e.preventDefault();
      handleDrag(e);
    }
  }, { passive: false });

  window.addEventListener('mouseup', () => {
    isDraggingProgress = false;
  });
  
  window.addEventListener('touchend', () => {
    isDraggingProgress = false;
  });
}

// Call setupStreamProgress in init or when stream opens
// Since elements exist in DOM, we can call it in init or setupEventListeners
// But let's add it to setupEventListeners

// Helper to check if item is video
function isVideoItem(item) {
  return (item.tags || []).includes('视频');
}

function toggleFitMode() {
  const video = document.getElementById('streamVideo');
  if (!video) return;
  
  if (video.style.objectFit === 'cover') {
    video.style.objectFit = 'contain';
    fitModeBtn.textContent = '填充模式';
  } else {
    video.style.objectFit = 'cover';
    fitModeBtn.textContent = '完整模式';
  }
}

function toggleFitMode() {
  const video = document.getElementById('streamVideo');
  if (!video) return;
  
  if (video.style.objectFit === 'cover') {
    video.style.objectFit = 'contain';
    fitModeBtn.textContent = '填充模式';
  } else {
    video.style.objectFit = 'cover';
    fitModeBtn.textContent = '完整模式';
  }
}
