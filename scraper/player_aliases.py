"""
Alias de nombres de jugadores compartido por los data_scraper*.py de las 4 ligas.

La planilla oficial a veces trae el mismo jugador con dos grafías (typo corregido
a mitad de temporada), y el frontend agrupa por "Nombre completo||Equipo", así que
el jugador se parte en dos filas de tabla. Acá se mapea (equipo, nombre crudo) al
nombre canónico, en el formato del CSV de stats ("APELLIDO, I.").

Para sumar un caso: agregar la entrada en la liga que corresponda. El nombre canónico
es el que figura en la ficha oficial del jugador / en players_dob.csv. Hay que
corregir también las filas ya guardadas en el CSV (el scraper no reescribe las cacheadas).
"""

# {liga: {(equipo, nombre_crudo): nombre_canonico}}
PLAYER_NAME_ALIASES: dict[str, dict[tuple[str, str], str]] = {
    "liga_argentina": {},
    "liga_nacional": {
        # Typo de planilla del 30/09 al 27/10/2026; la ficha oficial es "Diego Collomb"
        ("SAN MARTÍN (C)", "COLOMB, D."): "COLLOMB, D.",
    },
    "liga_femenina": {},
    "liga_proximo": {},
}


def canonical_player_name(liga: str, equipo: str, nombre_completo: str) -> str:
    """Devuelve el nombre canónico si hay alias para (equipo, nombre); si no, el mismo."""
    return PLAYER_NAME_ALIASES.get(liga, {}).get((equipo, nombre_completo), nombre_completo)
