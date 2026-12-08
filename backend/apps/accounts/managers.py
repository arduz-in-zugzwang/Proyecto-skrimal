from django.contrib.auth.base_user import BaseUserManager


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, ci, full_name, role, password=None, **extra_fields):
        if not ci:
            raise ValueError('The CI is required.')
        if not full_name:
            raise ValueError('The full name is required.')
        if role is None:
            raise ValueError('The role is required.')

        user = self.model(
            ci=str(ci).strip(),
            full_name=full_name.strip(),
            role=role,
            **extra_fields,
        )
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, ci, full_name, role, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('is_active', True)

        if extra_fields.get('is_staff') is not True:
            raise ValueError('A superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('A superuser must have is_superuser=True.')

        return self.create_user(
            ci=ci,
            full_name=full_name,
            role=role,
            password=password,
            **extra_fields,
        )
