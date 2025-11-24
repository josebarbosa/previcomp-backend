// knexfile.js

module.exports = {
  development: {
    client: 'sqlite3',
    connection: {
      filename: './dev.sqlite3' // O arquivo onde o DB será armazenado
    },
    useNullAsDefault: true, // Necessário para SQLite
    migrations: {
      directory: './db/migrations'
    }
  }
};