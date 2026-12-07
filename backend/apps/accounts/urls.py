from django.conf import settings
from django.urls import path

from .views import RegistrationView, RegistryLookupView, csrf_token, jwt_unavailable

urlpatterns = [
    path('auth/register/lookup/', RegistryLookupView.as_view(), name='registry-lookup'),
    path('auth/register/', RegistrationView.as_view(), name='registration'),
    path('auth/csrf/', csrf_token, name='csrf-token'),
]

if settings.JWT_AVAILABLE:
    from .jwt_views import CodeListView, ContextView, LoginView, LogoutView, ProfileView, RefreshView

    urlpatterns += [
        path('auth/login/', LoginView.as_view()),
        path('auth/refresh/', RefreshView.as_view()),
        path('auth/logout/', LogoutView.as_view()),
        path('auth/me/', ProfileView.as_view()),
        path('auth/active-code/', ContextView.as_view()),
        path('student-codes/', CodeListView.as_view()),
    ]
else:
    urlpatterns += [
        path(route, jwt_unavailable) for route in (
            'auth/login/', 'auth/refresh/', 'auth/logout/', 'auth/me/', 'auth/active-code/', 'student-codes/',
        )
    ]
