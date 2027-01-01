"""Makes src/components/strandparken/lib/food/frida.json from DTU's dataset, FCDB_<version>_Dataset.xlsx
(https://doi.org/10.11583/DTU.32312844, CC BY 4.0). Run once per new version:

    pip install openpyxl && python3 scripts/frida-import.py <file.xlsx>

Takes the labelling values ("deklaration"), which are worked out the same way as the numbers on a package, so Frida foods and
scanned goods can be added together. Values are per 100 g, rounded to one decimal; a missing value is 0.
"""
import json
import pathlib
import sys

import openpyxl

COLUMNS = {'kcal': 359, 'protein': 317, 'carbs': 318, 'fat': 141}  # ParameterID in the sheet Data_Table

rows = list(openpyxl.load_workbook(sys.argv[1], read_only=True, data_only=True)['Data_Table'].iter_rows(values_only=True))
ids = [str(c) for c in rows[3]]
at = [ids.index(str(p)) for p in COLUMNS.values()]


def number(value):
    n = round(float(value or 0), 1)
    return int(n) if n == int(n) else n


foods = [[int(r[2]), ' '.join(r[0].split()), *(number(r[i]) for i in at)] for r in rows[4:] if r[2] is not None]
foods.sort()
assert len(foods) > 1000 and len({f[0] for f in foods}) == len(foods)
assert all(0 <= f[2] <= 950 and all(0 <= v <= 100 for v in f[3:]) for f in foods)

out = pathlib.Path(__file__).parent.parent / 'src/components/strandparken/lib/food/frida.json'
head = {
    'source': 'Den Danske Fødevaredatabase (Frida), version 6.1, maj 2026, DTU Fødevareinstituttet. https://doi.org/10.11583/DTU.32312844',
    'license': 'CC BY 4.0', 'changes': 'Labelling values for kcal, protein, carbs and fat only, rounded to one decimal.',
}
lines = ',\n'.join(json.dumps(f, ensure_ascii=False, separators=(',', ':')) for f in foods)
out.write_text(json.dumps(head, ensure_ascii=False, indent=2)[:-2] + ',\n  "foods": [\n' + lines + '\n]}\n', encoding='utf-8')
print(len(foods), 'foods')
