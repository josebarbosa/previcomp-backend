// migrations/20230101000001_create_users_table.js

exports.up = function(knex) {
    return knex.schema.createTable('users', function(table) {
        table.increments('id').primary();
        table.string('email').unique().notNullable();
        table.string('password_hash').notNullable();
        table.string('display_name');
    })
    .then(() => {
        // Insere o usuário mock
        return knex('users').insert({
            id: 1, 
            email: 'teste@exemplo.com',
            // Senha '123456' hasheada:
            password_hash: '$2b$10$gM.q8d1bQ/s3.7yW8kS0v.eC2gT4L7D9X.x/rJ0X9R6J8A0/vV1u', 
            display_name: 'Usuário Teste'
        });
    });
};

exports.down = function(knex) {
    return knex.schema.dropTable('users');
};