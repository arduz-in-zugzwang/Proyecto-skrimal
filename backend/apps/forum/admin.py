from django.contrib import admin

from .models import CommentVersion, ForumComment, ForumPost, PostVersion


@admin.register(ForumPost)
class ForumPostAdmin(admin.ModelAdmin):
    list_display = ('id', 'author', 'course', 'published_at')
    list_filter = ('course', 'published_at')
    search_fields = ('author__ci', 'author__full_name', 'course__code', 'course__name')
    list_select_related = ('author', 'course')


@admin.register(PostVersion)
class PostVersionAdmin(admin.ModelAdmin):
    list_display = (
        'post',
        'version_number',
        'title',
        'audit_status',
        'action_user',
        'action_at',
    )
    list_filter = ('audit_status', 'action_at')
    search_fields = ('title', 'content', 'post__author__ci')
    list_select_related = ('post', 'post__author', 'action_user')


@admin.register(ForumComment)
class ForumCommentAdmin(admin.ModelAdmin):
    list_display = ('id', 'post', 'author', 'parent', 'published_at')
    list_filter = ('published_at',)
    search_fields = ('author__ci', 'author__full_name', 'post__course__code')
    list_select_related = ('post', 'post__course', 'author', 'parent')


@admin.register(CommentVersion)
class CommentVersionAdmin(admin.ModelAdmin):
    list_display = (
        'comment',
        'version_number',
        'audit_status',
        'action_user',
        'action_at',
    )
    list_filter = ('audit_status', 'action_at')
    search_fields = ('content', 'comment__author__ci')
    list_select_related = ('comment', 'comment__author', 'action_user')
