def is_transferred(first, second, third, final):
    """Regla del proyecto: solo promedio final registrado significa convalidación."""
    return first is None and second is None and third is None and final is not None
