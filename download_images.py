from pathlib import Path
from urllib.request import urlretrieve

root = Path(__file__).resolve().parent / 'images'
root.mkdir(parents=True, exist_ok=True)

items = {
    'Rice.jpg': 'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=800&q=80',
    'Chicken.jpg': 'https://images.unsplash.com/photo-1562967916-eb82221dfb92?auto=format&fit=crop&w=800&q=80',
    'Ngohiong.jpg': 'https://images.unsplash.com/photo-1559847844-5315695dadae?auto=format&fit=crop&w=800&q=80',
    'Siomai.jpg': 'https://images.unsplash.com/photo-1559847844-5315695dadae?auto=format&fit=crop&w=800&q=80',
    'Lumpia.jpg': 'https://images.unsplash.com/photo-1617093727343-374698b1b08d?auto=format&fit=crop&w=800&q=80',
    'Bola-Bola.jpg': 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=800&q=80',
    'SoftDrinks.jpeg': 'https://images.unsplash.com/photo-1622483767028-3f66f2b7420e?auto=format&fit=crop&w=800&q=80',
}

for name, url in items.items():
    target = root / name
    if not target.exists():
        urlretrieve(url, target)
        print(f'Downloaded {name}')
    else:
        print(f'Skipped {name} (already exists)')

print(f'Finished. {len(list(root.iterdir()))} files in {root}')
