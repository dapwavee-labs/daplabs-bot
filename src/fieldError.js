// Kesalahan isian: `field` memberi tahu dashboard kolom mana yang harus ditandai.
class FieldError extends Error {
  constructor(message, field) {
    super(message);
    this.field = field;
  }
}

module.exports = { FieldError };
