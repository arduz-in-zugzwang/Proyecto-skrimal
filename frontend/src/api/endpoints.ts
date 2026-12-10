export const endpoints = {
  lookup: '/auth/register/lookup/',
  register: '/auth/register/',
  login: '/auth/login/',
  refresh: '/auth/refresh/',
  logout: '/auth/logout/',
  codes: '/student-codes/',
  activeCode: '/auth/active-code/',
  me: '/auth/me/',
  csrf: '/auth/csrf/',
  curriculum: '/curriculum/active/',
  curriculumCourse: (nodeId: number) => `/curriculum/active/courses/${nodeId}/`,
} as const
