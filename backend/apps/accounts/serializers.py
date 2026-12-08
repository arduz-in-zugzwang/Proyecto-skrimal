from rest_framework import serializers

from .identifiers import canonical_ci


class TextIdentifier(serializers.CharField):
    def to_internal_value(self, data):
        if not isinstance(data, str):
            self.fail('invalid')
        return super().to_internal_value(data)


class RegistryLookupSerializer(serializers.Serializer):
    ci = TextIdentifier(max_length=50)
    complemento = TextIdentifier(max_length=49, required=False, allow_blank=True)

    def validate(self, attrs):
        attrs['ci'] = canonical_ci(attrs['ci'], attrs.pop('complemento', ''))
        return attrs


class RegistrationSerializer(RegistryLookupSerializer):
    codigo = TextIdentifier(max_length=30)
    password = serializers.CharField(trim_whitespace=False, write_only=True, max_length=256)
    confirmar_password = serializers.CharField(trim_whitespace=False, write_only=True, max_length=256)
    acepta_terminos = serializers.BooleanField()

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if self.initial_data.get('acepta_terminos') is not True:
            raise serializers.ValidationError({'acepta_terminos': 'Debes aceptar los términos.'})
        if attrs['password'] != attrs['confirmar_password']:
            raise serializers.ValidationError({'confirmar_password': 'Las contraseñas deben coincidir.'})
        return attrs
