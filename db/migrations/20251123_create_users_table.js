// db/migrations/XXXXXXXXXX_create_users_table.js (o XXXXXXX é a data)

exports.up = function(knex) {
  return knex.schema.createTable('users', (table) => {
    table.increments('id').primary();
    table.string('email').unique().notNullable();
    table.string('password_hash').notNullable(); // Armazenará a senha criptografada
    table.string('google_id').unique(); // Manteremos o ID do Google aqui também
    table.string('display_name');
  });
};

exports.down = function(knex) {
  return knex.schema.dropTable('users');
};
