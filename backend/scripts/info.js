// read only: saved web addresses and files of the nine restaurants
const R = '/opt/render/project/src/backend'; const { db } = require(R + '/firebase');
(async () => { const s = await db.collection('restaurants').get(); for (const d of s.docs) { const x = d.data(); if (!/^(Gibson|Hugo|El Che|RL Rest|Tavern on|Perilla S|Terrace 16|Il Porc|Siena Tav)/.test(x.name)) continue; const o = {}; for (const [k, v] of Object.entries(x)) if (/url|site|web|menu|count|source/i.test(k)) o[k] = v; console.log(d.id, x.name, JSON.stringify(o).slice(0, 330)); } process.exit(0); })();
