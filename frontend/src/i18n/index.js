import { zh, en as uiEn } from './ui'
import { createI18n } from 'vue-i18n'
import zhCN from './zh-CN.js'
import en from './en.js'

// 检测语言：优先 localStorage，其次浏览器语言
function getLocale() {
  const saved = localStorage.getItem('locale')
  if (saved) return saved
  const browserLang = navigator.language || navigator.userLanguage
  if (browserLang.startsWith('zh')) return 'zh-CN'
  return 'en'
}

const i18n = createI18n({
  legacy: false,
  locale: getLocale(),
  fallbackLocale: 'zh-CN',
  messages: {
    'zh-CN': { ...zhCN, ui: zh },
    en: { ...en, ui: uiEn },
  },
})

export default i18n
