// 在页面执行：读取当前 data-theme
function getTheme() {
  return document.body.getAttribute('data-theme') || ''
}

// 在页面执行：设置 data-theme
function setTheme(value) {
  if (value) {
    document.body.setAttribute('data-theme', value)
  } else {
    document.body.removeAttribute('data-theme')
  }
  return document.body.getAttribute('data-theme') || ''
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return tab
}

async function readThemeFromPage() {
  const tab = await getActiveTab()
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: getTheme
  })
  return results[0]?.result ?? ''
}

async function writeThemeToPage(value) {
  const tab = await getActiveTab()
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: setTheme,
    args: [value]
  })
  return results[0]?.result ?? ''
}

function updateStatusDisplay(theme) {
  const el = document.getElementById('currentTheme')
  el.textContent = theme || '（未设置）'
}

// 初始化：从页面读取当前主题，同步到 UI
async function init() {
  const theme = await readThemeFromPage()
  document.getElementById('darkToggle').checked = theme === 'dark'
  updateStatusDisplay(theme)
}

// 暗色开关
document.getElementById('darkToggle').addEventListener('change', async (e) => {
  const value = e.target.checked ? 'dark' : ''
  const result = await writeThemeToPage(value)
  updateStatusDisplay(result)
})

// 自定义值应用
document.getElementById('applyBtn').addEventListener('click', async () => {
  const value = document.getElementById('customValue').value.trim()
  const result = await writeThemeToPage(value)
  // 同步暗色开关状态
  document.getElementById('darkToggle').checked = result === 'dark'
  updateStatusDisplay(result)
})

// 输入框回车也触发
document.getElementById('customValue').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('applyBtn').click()
})

init()
