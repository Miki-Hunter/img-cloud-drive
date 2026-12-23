import { createRouter, createWebHashHistory } from 'vue-router'
import ImageDetail from '../views/ImageDetail.vue'
import Gallery from '../views/Gallery.vue'
import { useAuthStore } from '../stores/auth'

const pages = ['Dashboard', 'Files', 'Folders', 'Users', 'Logs', 'Settings']
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', alias: ['/gallery', '/search'], component: Gallery },
    { path: '/gallery/:folderId', component: Gallery },
    { path: '/upload', component: () => import('../views/Upload.vue') },
    { path: '/file/:id', component: ImageDetail },
    { path: '/login', component: () => import('../views/Login.vue') },
    {
      path: '/admin',
      component: () => import('../views/admin/AdminLayout.vue'),
      redirect: '/admin/dashboard',
      children: pages.map((page) => ({
        path: page.toLowerCase(),
        component: () => import(`../views/admin/${page}.vue`),
      })),
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(to, from, saved) {
    return saved || { top: 0 }
  },
})
router.beforeEach((to) => {
  const auth = useAuthStore()
  if (to.path.startsWith('/admin') && !auth.isAdmin)
    return { path: '/login', query: { next: to.fullPath } }
  if (to.path === '/admin/settings' && !auth.isSuperAdmin) return '/admin/dashboard'
})
export default router
