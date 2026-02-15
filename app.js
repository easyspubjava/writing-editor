// --- 상태 ---
let currentFolderId = null;
let currentEntryId = null;
let quill = null;
let saveTimeout = null;
let contextTarget = null; // 우클릭 대상 { type: 'folder'|'entry', id }

// --- localStorage 키 ---
const FOLDERS_KEY = 'writing-editor-folders';
const ENTRIES_KEY = 'writing-editor-entries-v2';
const PASSWORD_KEY = 'writing-editor-password';

// ==========================================
// 비밀번호 잠금
// ==========================================
async function hashPassword(pw) {
  const encoded = new TextEncoder().encode(pw);
  const buffer = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(buffer)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function initLockScreen() {
  const lockScreen = document.getElementById('lock-screen');
  const titleEl = document.getElementById('lock-title');
  const pwInput = document.getElementById('lock-password');
  const confirmInput = document.getElementById('lock-password-confirm');
  const submitBtn = document.getElementById('lock-submit');
  const errorEl = document.getElementById('lock-error');

  const savedHash = localStorage.getItem(PASSWORD_KEY);
  const isFirstTime = !savedHash;

  if (isFirstTime) {
    titleEl.textContent = '비밀번호를 설정하세요';
    confirmInput.style.display = '';
  }

  async function handleSubmit() {
    const pw = pwInput.value;
    errorEl.textContent = '';

    if (!pw) {
      errorEl.textContent = '비밀번호를 입력하세요.';
      return;
    }

    if (isFirstTime) {
      const confirm = confirmInput.value;
      if (pw !== confirm) {
        errorEl.textContent = '비밀번호가 일치하지 않습니다.';
        return;
      }
      if (pw.length < 4) {
        errorEl.textContent = '4자리 이상 입력하세요.';
        return;
      }
      const hash = await hashPassword(pw);
      localStorage.setItem(PASSWORD_KEY, hash);
      unlock();
    } else {
      const hash = await hashPassword(pw);
      if (hash === savedHash) {
        unlock();
      } else {
        errorEl.textContent = '비밀번호가 틀렸습니다.';
        pwInput.value = '';
        pwInput.focus();
      }
    }
  }

  function unlock() {
    lockScreen.classList.add('hidden');
    init();
  }

  submitBtn.addEventListener('click', handleSubmit);
  pwInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (isFirstTime) confirmInput.focus();
      else handleSubmit();
    }
  });
  confirmInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleSubmit();
  });

  pwInput.focus();
}

// ==========================================
// 데이터 관리: 폴더
// ==========================================
function loadFolders() {
  const data = localStorage.getItem(FOLDERS_KEY);
  return data ? JSON.parse(data) : [];
}

function saveFolders(folders) {
  localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
}

function createFolder(name) {
  const folders = loadFolders();
  const folder = {
    id: Date.now().toString(),
    name,
    createdAt: new Date().toISOString(),
  };
  folders.push(folder);
  saveFolders(folders);
  return folder;
}

function renameFolder(id, newName) {
  const folders = loadFolders();
  const folder = folders.find(f => f.id === id);
  if (folder) {
    folder.name = newName;
    saveFolders(folders);
  }
}

function deleteFolder(id) {
  saveFolders(loadFolders().filter(f => f.id !== id));
  // 폴더에 속한 글도 모두 삭제
  saveEntries(loadEntries().filter(e => e.folderId !== id));
}

// ==========================================
// 데이터 관리: 글
// ==========================================
function loadEntries() {
  const data = localStorage.getItem(ENTRIES_KEY);
  return data ? JSON.parse(data) : [];
}

function saveEntries(entries) {
  localStorage.setItem(ENTRIES_KEY, JSON.stringify(entries));
}

function getEntriesByFolder(folderId) {
  return loadEntries().filter(e => e.folderId === folderId);
}

function getEntryById(id) {
  return loadEntries().find(e => e.id === id) || null;
}

function createEntry(folderId) {
  const entries = loadEntries();
  const entry = {
    id: Date.now().toString(),
    folderId,
    title: '새 글',
    content: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  entries.unshift(entry);
  saveEntries(entries);
  return entry;
}

function updateEntry(id, updates) {
  const entries = loadEntries();
  const idx = entries.findIndex(e => e.id === id);
  if (idx === -1) return;
  entries[idx] = { ...entries[idx], ...updates, updatedAt: new Date().toISOString() };
  saveEntries(entries);
}

function deleteEntry(id) {
  saveEntries(loadEntries().filter(e => e.id !== id));
}

// ==========================================
// Quill 초기화
// ==========================================
function initQuill() {
  quill = new Quill('#editor', {
    theme: 'snow',
    placeholder: '여기에 글을 작성하세요...',
    modules: {
      toolbar: [
        [{ header: [1, 2, 3, false] }],
        ['bold', 'italic', 'underline', 'strike'],
        [{ list: 'ordered' }, { list: 'bullet' }],
        ['blockquote'],
        ['clean'],
      ],
    },
  });

  quill.on('text-change', () => {
    updateCharCount();
    scheduleAutoSave();
  });

  quill.disable();
}

// ==========================================
// 글자 수 카운트
// ==========================================
function updateCharCount() {
  const text = quill.getText().trim();
  document.getElementById('char-count').textContent = `${text.length}자`;
}

// ==========================================
// 자동 저장
// ==========================================
function scheduleAutoSave() {
  if (!currentEntryId) return;
  const statusEl = document.getElementById('save-status');
  statusEl.textContent = '저장 중...';

  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    const content = JSON.stringify(quill.getContents());
    const title = document.getElementById('entry-title').value;
    updateEntry(currentEntryId, { content, title });
    statusEl.textContent = '저장됨';
    renderEntryList();
  }, 1000);
}

// ==========================================
// 렌더링: 폴더 목록
// ==========================================
function renderFolderList() {
  const listEl = document.getElementById('folder-list');
  const folders = loadFolders();

  listEl.innerHTML = '';
  folders.forEach(folder => {
    const li = document.createElement('li');
    li.classList.toggle('active', folder.id === currentFolderId);
    li.dataset.id = folder.id;

    const icon = document.createElement('span');
    icon.className = 'folder-icon';
    icon.textContent = '📁';

    const name = document.createElement('span');
    name.className = 'folder-name';
    name.textContent = folder.name;

    const count = document.createElement('span');
    count.className = 'folder-count';
    const entryCount = getEntriesByFolder(folder.id).length;
    count.textContent = entryCount > 0 ? entryCount : '';

    li.appendChild(icon);
    li.appendChild(name);
    li.appendChild(count);

    li.addEventListener('click', () => selectFolder(folder.id));
    li.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showContextMenu(e, 'folder', folder.id);
    });

    listEl.appendChild(li);
  });
}

// ==========================================
// 렌더링: 글 목록
// ==========================================
function renderEntryList() {
  const listEl = document.getElementById('entry-list');
  const searchQuery = document.getElementById('search-input').value.toLowerCase();

  if (!currentFolderId) {
    listEl.innerHTML = '';
    return;
  }

  let entries = getEntriesByFolder(currentFolderId);
  if (searchQuery) {
    entries = entries.filter(e => {
      const titleMatch = e.title.toLowerCase().includes(searchQuery);
      let contentText = '';
      try {
        const delta = JSON.parse(e.content);
        contentText = delta.ops.map(op => typeof op.insert === 'string' ? op.insert : '').join('');
      } catch { contentText = ''; }
      return titleMatch || contentText.toLowerCase().includes(searchQuery);
    });
  }

  listEl.innerHTML = '';
  entries.forEach(entry => {
    const li = document.createElement('li');
    li.classList.toggle('active', entry.id === currentEntryId);

    let preview = '';
    try {
      const delta = JSON.parse(entry.content);
      preview = delta.ops.map(op => typeof op.insert === 'string' ? op.insert : '').join('').substring(0, 40);
    } catch { preview = ''; }

    const date = new Date(entry.updatedAt);
    const dateStr = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;

    li.innerHTML = `
      <div class="entry-item-title">${escapeHtml(entry.title)}</div>
      <div class="entry-item-date">${dateStr}</div>
      <div class="entry-item-preview">${escapeHtml(preview)}</div>
    `;
    li.addEventListener('click', () => selectEntry(entry.id));
    li.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showContextMenu(e, 'entry', entry.id);
    });
    listEl.appendChild(li);
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ==========================================
// 폴더 선택
// ==========================================
function selectFolder(id) {
  currentFolderId = id;
  currentEntryId = null;

  const folders = loadFolders();
  const folder = folders.find(f => f.id === id);
  document.getElementById('current-folder-name').textContent = folder ? folder.name : '';
  document.getElementById('new-entry').style.display = '';

  renderFolderList();
  renderEntryList();

  const entries = getEntriesByFolder(id);
  if (entries.length > 0) {
    selectEntry(entries[0].id);
  } else {
    showEmptyEditor();
  }
}

// ==========================================
// 글 선택
// ==========================================
function selectEntry(id) {
  currentEntryId = id;
  const entry = getEntryById(id);
  if (!entry) return;

  document.getElementById('entry-title').value = entry.title;
  document.getElementById('entry-title').disabled = false;
  document.getElementById('delete-entry').style.display = '';

  if (entry.content) {
    try {
      quill.setContents(JSON.parse(entry.content));
    } catch {
      quill.setText('');
    }
  } else {
    quill.setText('');
  }
  quill.enable();
  updateCharCount();
  document.getElementById('save-status').textContent = '저장됨';
  renderEntryList();
}

// ==========================================
// 빈 에디터 상태
// ==========================================
function showEmptyEditor() {
  currentEntryId = null;
  document.getElementById('entry-title').value = '';
  document.getElementById('entry-title').disabled = true;
  document.getElementById('delete-entry').style.display = 'none';
  quill.setText('');
  quill.disable();
  document.getElementById('char-count').textContent = '0자';
  document.getElementById('save-status').textContent = '';
}

// ==========================================
// 컨텍스트 메뉴 (우클릭)
// ==========================================
function showContextMenu(e, type, id) {
  contextTarget = { type, id };
  const menu = document.getElementById('context-menu');
  menu.style.display = 'block';
  menu.style.left = e.clientX + 'px';
  menu.style.top = e.clientY + 'px';
}

function hideContextMenu() {
  document.getElementById('context-menu').style.display = 'none';
  contextTarget = null;
}

function handleContextAction(action) {
  if (!contextTarget) return;

  if (action === 'rename') {
    if (contextTarget.type === 'folder') {
      const folders = loadFolders();
      const folder = folders.find(f => f.id === contextTarget.id);
      if (!folder) return;
      const newName = prompt('새 이름을 입력하세요:', folder.name);
      if (newName && newName.trim()) {
        renameFolder(contextTarget.id, newName.trim());
        renderFolderList();
        if (currentFolderId === contextTarget.id) {
          document.getElementById('current-folder-name').textContent = newName.trim();
        }
      }
    } else if (contextTarget.type === 'entry') {
      const entry = getEntryById(contextTarget.id);
      if (!entry) return;
      const newTitle = prompt('새 제목을 입력하세요:', entry.title);
      if (newTitle && newTitle.trim()) {
        updateEntry(contextTarget.id, { title: newTitle.trim() });
        renderEntryList();
        if (currentEntryId === contextTarget.id) {
          document.getElementById('entry-title').value = newTitle.trim();
        }
      }
    }
  }

  if (action === 'delete') {
    if (contextTarget.type === 'folder') {
      const folders = loadFolders();
      const folder = folders.find(f => f.id === contextTarget.id);
      if (!folder) return;
      const count = getEntriesByFolder(contextTarget.id).length;
      const msg = count > 0
        ? `"${folder.name}" 노트북과 안에 있는 글 ${count}개를 모두 삭제하시겠습니까?`
        : `"${folder.name}" 노트북을 삭제하시겠습니까?`;
      if (!confirm(msg)) return;
      deleteFolder(contextTarget.id);
      if (currentFolderId === contextTarget.id) {
        currentFolderId = null;
        currentEntryId = null;
        document.getElementById('current-folder-name').textContent = '노트북을 선택하세요';
        document.getElementById('new-entry').style.display = 'none';
        document.getElementById('entry-list').innerHTML = '';
        showEmptyEditor();
      }
      renderFolderList();
    } else if (contextTarget.type === 'entry') {
      if (!confirm('이 글을 삭제하시겠습니까?')) return;
      deleteEntry(contextTarget.id);
      if (currentEntryId === contextTarget.id) {
        currentEntryId = null;
        const entries = getEntriesByFolder(currentFolderId);
        if (entries.length > 0) {
          selectEntry(entries[0].id);
        } else {
          showEmptyEditor();
        }
      }
      renderEntryList();
      renderFolderList();
    }
  }

  hideContextMenu();
}

// ==========================================
// 이벤트 바인딩
// ==========================================
function bindEvents() {
  // 새 노트북
  document.getElementById('new-folder').addEventListener('click', () => {
    const name = prompt('노트북 이름을 입력하세요:');
    if (name && name.trim()) {
      const folder = createFolder(name.trim());
      renderFolderList();
      selectFolder(folder.id);
    }
  });

  // 새 글
  document.getElementById('new-entry').addEventListener('click', () => {
    if (!currentFolderId) return;
    const entry = createEntry(currentFolderId);
    renderEntryList();
    renderFolderList();
    selectEntry(entry.id);
  });

  // 검색
  document.getElementById('search-input').addEventListener('input', () => {
    renderEntryList();
  });

  // 제목 변경 시 자동 저장
  document.getElementById('entry-title').addEventListener('input', () => {
    scheduleAutoSave();
  });

  // 글 삭제 버튼
  document.getElementById('delete-entry').addEventListener('click', () => {
    if (!currentEntryId) return;
    if (!confirm('이 글을 삭제하시겠습니까?')) return;
    deleteEntry(currentEntryId);
    currentEntryId = null;
    renderEntryList();
    renderFolderList();

    const entries = getEntriesByFolder(currentFolderId);
    if (entries.length > 0) {
      selectEntry(entries[0].id);
    } else {
      showEmptyEditor();
    }
  });

  // 컨텍스트 메뉴 액션
  document.querySelectorAll('#context-menu button').forEach(btn => {
    btn.addEventListener('click', () => handleContextAction(btn.dataset.action));
  });

  // 클릭 시 컨텍스트 메뉴 닫기
  document.addEventListener('click', () => hideContextMenu());

  // 설정 모달
  bindSettingsModal();
}

// ==========================================
// 설정 모달
// ==========================================
function bindSettingsModal() {
  const modal = document.getElementById('settings-modal');
  const openBtn = document.getElementById('settings-btn');
  const closeBtn = document.getElementById('settings-close');
  const changePwBtn = document.getElementById('settings-change-pw');
  const errorEl = document.getElementById('settings-error');
  const successEl = document.getElementById('settings-success');

  function openModal() {
    modal.classList.remove('hidden');
    document.getElementById('settings-current-pw').value = '';
    document.getElementById('settings-new-pw').value = '';
    document.getElementById('settings-new-pw-confirm').value = '';
    errorEl.textContent = '';
    successEl.textContent = '';
    document.getElementById('settings-current-pw').focus();
  }

  function closeModal() {
    modal.classList.add('hidden');
  }

  openBtn.addEventListener('click', openModal);
  closeBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  changePwBtn.addEventListener('click', async () => {
    const currentPw = document.getElementById('settings-current-pw').value;
    const newPw = document.getElementById('settings-new-pw').value;
    const newPwConfirm = document.getElementById('settings-new-pw-confirm').value;
    errorEl.textContent = '';
    successEl.textContent = '';

    if (!currentPw) {
      errorEl.textContent = '현재 비밀번호를 입력하세요.';
      return;
    }

    const currentHash = await hashPassword(currentPw);
    const savedHash = localStorage.getItem(PASSWORD_KEY);
    if (currentHash !== savedHash) {
      errorEl.textContent = '현재 비밀번호가 틀렸습니다.';
      return;
    }

    if (!newPw) {
      errorEl.textContent = '새 비밀번호를 입력하세요.';
      return;
    }
    if (newPw.length < 4) {
      errorEl.textContent = '새 비밀번호는 4자리 이상이어야 합니다.';
      return;
    }
    if (newPw !== newPwConfirm) {
      errorEl.textContent = '새 비밀번호가 일치하지 않습니다.';
      return;
    }

    const newHash = await hashPassword(newPw);
    localStorage.setItem(PASSWORD_KEY, newHash);
    successEl.textContent = '비밀번호가 변경되었습니다.';
    document.getElementById('settings-current-pw').value = '';
    document.getElementById('settings-new-pw').value = '';
    document.getElementById('settings-new-pw-confirm').value = '';
  });
}

// ==========================================
// 초기화
// ==========================================
function init() {
  initQuill();
  bindEvents();
  renderFolderList();

  // 폴더가 있으면 첫 번째 폴더 선택
  const folders = loadFolders();
  if (folders.length > 0) {
    selectFolder(folders[0].id);
  }
}

document.addEventListener('DOMContentLoaded', initLockScreen);
