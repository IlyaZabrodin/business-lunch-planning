const express = require('express');
const cors = require('cors');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = process.env.PORT || 3000;

// --- Middleware ---
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// --- Database setup ---
const dbPath = path.join(__dirname, 'business-lunch.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS menu_variants (
      id TEXT PRIMARY KEY,
      day_label TEXT NOT NULL,
      variant_label TEXT NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS dishes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS menu_dishes (
      id TEXT PRIMARY KEY,
      menu_id TEXT NOT NULL,
      dish_id TEXT NOT NULL,
      FOREIGN KEY (menu_id) REFERENCES menu_variants(id) ON DELETE CASCADE,
      FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
    )
  `);

  // Seed some initial dishes (nomenclature)
  db.run(
    `
      INSERT OR IGNORE INTO dishes (id, name, type)
      VALUES 
        ('d1', 'Цезарь', 'salad'),
        ('d2', 'Борщ', 'soup'),
        ('d3', 'Стейк', 'main'),
        ('d4', 'Компот', 'drink'),
        ('d5', 'Чизкейк', 'dessert')
    `
  );
});

const DISH_TYPES_ORDER = ['salad', 'soup', 'main', 'drink', 'dessert'];

// --- Helper functions ---
function generateId(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function validateDishType(type) {
  return DISH_TYPES_ORDER.includes(type);
}

// --- REST API ---

// Get all menu variants with dishes
app.get('/api/menu-variants', (req, res) => {
  db.all(`SELECT * FROM menu_variants`, [], (err, variants) => {
    if (err) return res.status(500).json({ error: 'DB_ERROR' });

    const variantIds = variants.map(v => v.id);
    if (variantIds.length === 0) {
      return res.json([]);
    }

    const placeholders = variantIds.map(() => '?').join(',');
    db.all(
      `
        SELECT md.id as menu_dish_id, md.menu_id, d.*
        FROM menu_dishes md
        JOIN dishes d ON d.id = md.dish_id
        WHERE md.menu_id IN (${placeholders})
      `,
      variantIds,
      (err2, rows) => {
        if (err2) return res.status(500).json({ error: 'DB_ERROR' });

        const byMenu = {};
        variants.forEach(v => {
          byMenu[v.id] = [];
        });

        rows.forEach(r => {
          byMenu[r.menu_id].push({
            id: r.id,
            menu_dish_id: r.menu_dish_id,
            name: r.name,
            type: r.type,
          });
        });

        const dayCounts = {};
        variants.forEach(v => {
          dayCounts[v.day_label] = (dayCounts[v.day_label] || 0) + 1;
        });

        const result = variants.map(v => {
          const variantMatch = v.variant_label.match(/Вариант (\d+)/);
          const variantNumber = variantMatch ? parseInt(variantMatch[1]) : null;
          return {
            ...v,
            variant_number: variantNumber,
            dishes: byMenu[v.id].sort(
              (a, b) =>
                DISH_TYPES_ORDER.indexOf(a.type) -
                DISH_TYPES_ORDER.indexOf(b.type)
            ),
          };
        });

        res.json(result);
      }
    );
  });
});

// Create menu variant
app.post('/api/menu-variants', (req, res) => {
  const { day_label } = req.body || {};
  if (!day_label) {
    return res.status(400).json({ error: 'INVALID_DATA' });
  }

  db.all(
    `SELECT COUNT(*) as count FROM menu_variants WHERE day_label = ?`,
    [day_label],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'DB_ERROR' });
      const variantNumber = (rows[0].count || 0) + 1;
      const variantLabel = `Вариант ${variantNumber}`;
      const id = generateId('menu');
      db.run(
        `INSERT INTO menu_variants (id, day_label, variant_label) VALUES (?, ?, ?)`,
        [id, day_label, variantLabel],
        function (err2) {
          if (err2) return res.status(500).json({ error: 'DB_ERROR' });
          res.status(201).json({ id, day_label, variant_label: variantLabel, variant_number: variantNumber, dishes: [] });
        }
      );
    }
  );
});

// Update menu variant
app.put('/api/menu-variants/:id', (req, res) => {
  const { id } = req.params;
  const { day_label, variant_label } = req.body || {};
  if (!day_label || !variant_label) {
    return res.status(400).json({ error: 'INVALID_DATA' });
  }

  db.get(`SELECT day_label, variant_label FROM menu_variants WHERE id = ?`, [id], (err, oldMenu) => {
    if (err) return res.status(500).json({ error: 'DB_ERROR' });
    if (!oldMenu) return res.status(404).json({ error: 'NOT_FOUND' });

    db.all(
      `SELECT id FROM menu_variants WHERE day_label = ? AND variant_label = ? AND id != ?`,
      [day_label, variant_label, id],
      (err2, existing) => {
        if (err2) return res.status(500).json({ error: 'DB_ERROR' });
        if (existing.length > 0) {
          return res.status(409).json({
            error: 'DUPLICATE_COMBINATION',
            message: 'Меню с такой комбинацией дня и номера варианта уже существует.',
          });
        }

        const isDayChanged = oldMenu.day_label !== day_label;
        
        if (isDayChanged) {
          db.all(
            `SELECT COUNT(*) as count FROM menu_variants WHERE day_label = ? AND id != ?`,
            [day_label, id],
            (err3, rows) => {
              if (err3) return res.status(500).json({ error: 'DB_ERROR' });
              const variantNumber = (rows[0].count || 0) + 1;
              const newVariantLabel = `Вариант ${variantNumber}`;
              db.run(
                `UPDATE menu_variants SET day_label = ?, variant_label = ? WHERE id = ?`,
                [day_label, newVariantLabel, id],
                function (err4) {
                  if (err4) return res.status(500).json({ error: 'DB_ERROR' });
                  if (this.changes === 0) {
                    return res.status(404).json({ error: 'NOT_FOUND' });
                  }
                  res.json({ id, day_label, variant_label: newVariantLabel, variant_number: variantNumber });
                }
              );
            }
          );
        } else {
          db.run(
            `UPDATE menu_variants SET variant_label = ? WHERE id = ?`,
            [variant_label, id],
            function (err3) {
              if (err3) return res.status(500).json({ error: 'DB_ERROR' });
              if (this.changes === 0) {
                return res.status(404).json({ error: 'NOT_FOUND' });
              }
              res.json({ id, day_label, variant_label });
            }
          );
        }
      }
    );
  });
});

// Delete menu variant
app.delete('/api/menu-variants/:id', (req, res) => {
  const { id } = req.params;
  db.run(`DELETE FROM menu_dishes WHERE menu_id = ?`, [id], (err) => {
    if (err) return res.status(500).json({ error: 'DB_ERROR' });
    db.run(`DELETE FROM menu_variants WHERE id = ?`, [id], function (err2) {
      if (err2) return res.status(500).json({ error: 'DB_ERROR' });
      if (this.changes === 0) {
        return res.status(404).json({ error: 'NOT_FOUND' });
      }
      res.status(204).end();
    });
  });
});

// List dish nomenclature
app.get('/api/dishes', (req, res) => {
  db.all(`SELECT * FROM dishes`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'DB_ERROR' });
    res.json(rows);
  });
});

// Create dish in nomenclature
app.post('/api/dishes', (req, res) => {
  const { name, type } = req.body || {};
  if (!name || !type || !validateDishType(type)) {
    return res.status(400).json({ error: 'INVALID_DATA' });
  }
  const id = generateId('dish');
  db.run(
    `INSERT INTO dishes (id, name, type) VALUES (?, ?, ?)`,
    [id, name, type],
    function (err) {
      if (err) return res.status(500).json({ error: 'DB_ERROR' });
      res.status(201).json({ id, name, type });
    }
  );
});

// Add dish to menu (with validation: no duplicate type)
app.post('/api/menu-variants/:menuId/dishes', (req, res) => {
  const { menuId } = req.params;
  const { dishId } = req.body || {};
  if (!dishId) {
    return res.status(400).json({ error: 'INVALID_DATA' });
  }

  db.get(`SELECT type FROM dishes WHERE id = ?`, [dishId], (err, dish) => {
    if (err) return res.status(500).json({ error: 'DB_ERROR' });
    if (!dish) return res.status(404).json({ error: 'DISH_NOT_FOUND' });

    db.all(
      `
        SELECT d.type
        FROM menu_dishes md
        JOIN dishes d ON d.id = md.dish_id
        WHERE md.menu_id = ?
      `,
      [menuId],
      (err2, rows) => {
        if (err2) return res.status(500).json({ error: 'DB_ERROR' });

        const hasSameType = rows.some(r => r.type === dish.type);
        if (hasSameType) {
          return res.status(409).json({
            error: 'TYPE_ALREADY_EXISTS',
            message:
              'В меню уже есть блюдо этого типа. Операция невозможна.',
          });
        }

        const id = generateId('md');
        db.run(
          `INSERT INTO menu_dishes (id, menu_id, dish_id) VALUES (?, ?, ?)`,
          [id, menuId, dishId],
          function (err3) {
            if (err3) return res.status(500).json({ error: 'DB_ERROR' });
            res
              .status(201)
              .json({ id, menu_id: menuId, dish_id: dishId, type: dish.type });
          }
        );
      }
    );
  });
});

// Remove dish from menu
app.delete('/api/menu-dishes/:id', (req, res) => {
  const { id } = req.params;
  db.run(`DELETE FROM menu_dishes WHERE id = ?`, [id], function (err) {
    if (err) return res.status(500).json({ error: 'DB_ERROR' });
    if (this.changes === 0) {
      return res.status(404).json({ error: 'NOT_FOUND' });
    }
    res.status(204).end();
  });
});

// Move dish to another menu (with validation)
app.put('/api/menu-dishes/:id/move', (req, res) => {
  const { id } = req.params;
  const { targetMenuId } = req.body || {};
  if (!targetMenuId) {
    return res.status(400).json({ error: 'INVALID_DATA' });
  }

  db.get(
    `
      SELECT md.dish_id, d.type
      FROM menu_dishes md
      JOIN dishes d ON d.id = md.dish_id
      WHERE md.id = ?
    `,
    [id],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'DB_ERROR' });
      if (!row) return res.status(404).json({ error: 'NOT_FOUND' });

      db.all(
        `
          SELECT d.type
          FROM menu_dishes md
          JOIN dishes d ON d.id = md.dish_id
          WHERE md.menu_id = ?
        `,
        [targetMenuId],
        (err2, rows) => {
          if (err2) return res.status(500).json({ error: 'DB_ERROR' });

          const hasSameType = rows.some(r => r.type === row.type);
          if (hasSameType) {
            return res.status(409).json({
              error: 'TYPE_ALREADY_EXISTS',
              message:
                'В целевом меню уже есть блюдо этого типа. Операция невозможна.',
            });
          }

          db.run(
            `UPDATE menu_dishes SET menu_id = ? WHERE id = ?`,
            [targetMenuId, id],
            function (err3) {
              if (err3) return res.status(500).json({ error: 'DB_ERROR' });
              if (this.changes === 0) {
                return res.status(404).json({ error: 'NOT_FOUND' });
              }
              res.json({ id, menu_id: targetMenuId });
            }
          );
        }
      );
    }
  );
});

// Fallback to client SPA (if needed)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Business lunch server listening on port ${PORT}`);
});

