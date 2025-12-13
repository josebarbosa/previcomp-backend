// migrations/20230101000000_create_vinculos_table.js

exports.up = function(knex) {
    return knex.schema
        .createTable('vinculos', function(table) {
            table.increments('id').primary();
            // CHAVE ESTRANGEIRA QUE ESTAVA FALTANDO:
            table.integer('userId').unsigned().notNullable().references('id').inTable('users');
            
            table.string('nome_empresa').notNullable();
            table.string('nome_cargo').notNullable();
            table.string('tipo_regime').notNullable(); // CLT ou RPPS
            table.string('ente_rpps'); 
            table.string('regime_rpps'); 
            table.date('data_migracao'); 
            table.date('data_inicio').notNullable();
            table.date('data_fim'); 
        })
        .createTable('contribuicoes', function(table) {
            table.increments('id').primary();
            
            // CHAVE ESTRANGEIRA COM EXCLUSÃO EM CASCATA:
            table.integer('vinculoId').unsigned().notNullable().references('id').inTable('vinculos').onDelete('CASCADE');
            
            table.string('competencia').notNullable(); // YYYY-MM-DD ou YYYY-13-DD
            table.decimal('valor_contribuicao', 14, 2).notNullable().defaultTo(0.00);
            table.string('tipo').notNullable(); // RGPS ou RPPS
            
            table.unique(['vinculoId', 'competencia']); 
        });
};

exports.down = function(knex) {
    return knex.schema
        .dropTable('contribuicoes')
        .dropTable('vinculos');
};