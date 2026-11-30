| Measurement | Main worst (ms) | Branch worst (ms) |
|---|---:|---:|
| load: choose the file to the tree painted | 15205 | 12752 |
| select (click a dataset) | ✅ 72 | ✅ 64 |
| expand (Right arrow) | ✅ 80 | ✅ 48 |
| move (Down arrow) | ✅ 32 | ✅ 40 |
| select (Enter) | ✅ 48 | ✅ 56 |
| move (Up arrow) | ✅ 24 | ✅ 24 |
| collapse (Left arrow) | ✅ 56 | ✅ 64 |
| collapse the catalog (3,000 rows) | ❌ 248 | ❌ 224 |
| expand the catalog (3,000 rows) | ❌ 176 | ❌ 104 |
| filter: type a key ("water") | ✅ 24 | ✅ 24 |
| filter: key to tree painted ("water") | ✅ 92 | ✅ 47 |
| filter: clear (back to 3,000 rows) | ✅ 16 | ✅ 16 |
| filter: type a key ("data team") | ✅ 32 | ✅ 24 |
| filter: key to tree painted ("data team") | ✅ 33 | ✅ 40 |
| filter: type "water use 2" at 8 keys/s, slowest key | ✅ 24 | ✅ 24 |
| filter: type "water use 2", last key to tree painted | ✅ 34 | ✅ 30 |
| filter: type "data team 4" at 8 keys/s, slowest key | ✅ 24 | ✅ 24 |
| filter: type "data team 4", last key to tree painted | ✅ 32 | ✅ 36 |
| filter: type "json download" at 8 keys/s, slowest key | ✅ 16 | ✅ 16 |
| filter: type "json download", last key to tree painted | ✅ 0 | ✅ 0 |
| pick: open the list (3,000 contacts) | ✅ 72 | ✅ 80 |
| pick: type a key | ✅ 32 | ✅ 40 |
| pick: Down arrow | ✅ 32 | ✅ 16 |
| pick: Enter adds the contact | ❌ 176 | ❌ 136 |
| edit a copy (opens the copy) | ❌ 176 | ❌ 112 |
| create new distribution (opens its form) | ❌ 128 | ❌ 104 |
| back to the dataset | ✅ 56 | ✅ 48 |
| sample catalog: validation total | 28 | 26 |
| sample catalog: validation blocked | 0 | 0 |
| sample catalog: validation longest task | 0 | 0 |
| sample catalog: validation click | ✅ 16 | ✅ 16 |
| 3,000 datasets: validation total | 206 | 167 |
| 3,000 datasets: validation blocked | 156 | 150 |
| 3,000 datasets: validation longest task | 82 | 98 |
| 3,000 datasets: validation click | ❌ 128 | ❌ 104 |
| 10,000 datasets: validation total | 448 | Not completed |
| 10,000 datasets: validation blocked | 337 | Not completed |
| 10,000 datasets: validation longest task | 201 | Not completed |
| 10,000 datasets: validation click | ❌ 240 | Not completed |
