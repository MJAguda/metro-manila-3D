"""Changes to Taguig only. After editing, run:  python3 tools/tiles.py taguig

Double-click a building in the map to get its number and a line to paste here.
Types: INFORMAL HOUSE ROWHOUSE APARTMENT TOWER OFFICE SHOP MALL SHED SCHOOL CHURCH CIVIC CANOPY
"""

# change or remove mapped buildings:   123456: dict(type='SHOP', floors=3, height=10.5, name='Corner store'),
#                                      123456: dict(remove=True),
BUILDINGS = {
    580263354: dict(landmark=True),  # Grand Hyatt Manila: drawn by landmarks.js
}

# add new ones:   dict(at=(121.0365, 14.5794), size=(20, 12), turn=15, type='APARTMENT', floors=5, name='New building'),
ADD_BUILDINGS = [
]

# change or remove roads (OpenStreetMap way number):   123456: dict(width=9, lanes=2),   123456: dict(remove=True),
ROADS = {
}
