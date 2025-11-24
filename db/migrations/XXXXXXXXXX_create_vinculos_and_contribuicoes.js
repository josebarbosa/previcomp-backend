// db/migrations/XXXXXXXXXX_create_vinculos_and_contribuicoes.js (CORRETO)

// 1. A FUNÇÃO DE CRIAÇÃO (exports.up)
exports.up = function(knex) {
  return knex.schema
    // Tabela 1: Vínculos (Contêiner)
    .createTable('vinculos', (table) => {
      table.increments('id').primary();
      table.integer('user_id')
           .references('id')
           .inTable('users')
           .onDelete('CASCADE')
           .notNullable();
           
      table.string('tipo_regime').notNullable(); // Ex: INSS, RPPS, Facultativo
      table.string('ente_rpps'); // Ente Federativo (Município/Estado), nulo para INSS

      table.string('nome_empresa').notNullable();
      table.date('data_inicio').notNullable();
      table.date('data_fim');
      table.timestamps(true, true);
    })
    
    // Tabela 2: Contribuições (Mensal)
    .createTable('contribuicoes', (table) => {
      table.increments('id').primary();
      table.integer('vinculo_id')
           .references('id')
           .inTable('vinculos')
           .onDelete('CASCADE')
           .notNullable();

      table.date('mes_referencia').notNullable(); // Ex: 2025-01-01
      table.decimal('valor_contribuicao', 14, 2).notNullable(); 
      table.timestamps(true, true);
      
      table.unique(['vinculo_id', 'mes_referencia']); 
    });
};

// 2. A FUNÇÃO DE REVERSÃO (exports.down)
exports.down = function(knex) {
  return knex.schema
    // As tabelas devem ser removidas na ordem inversa da criação (Contribuições, depois Vínculos)
    .dropTable('contribuicoes')
    .dropTable('vinculos');
};