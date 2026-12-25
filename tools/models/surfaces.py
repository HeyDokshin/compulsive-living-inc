"""What each colour of a voxel thing is made of (`surface` in models.json5), named so that nothing is guessed from its colour."""


def surfaces(palette, own, usual):
    """`own` and `usual` (of all the things of a pack): 'wd wood, m metal'. A colour that neither names is an error."""
    said = {k: what for text in (usual, own) for keys, what in (part.split() for part in text.split(',') if part.strip()) for k in keys}
    missing = [k for k in palette if k not in said]
    if missing:
        raise ValueError(f'no surface for {missing} of {palette}')
    return {k: said[k] for k in palette}
