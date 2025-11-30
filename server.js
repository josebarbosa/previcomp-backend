// server.js

const express = require('express');
const passport = require('passport');
const session = require('express-session');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const LocalStrategy = require('passport-local').Strategy;
const bcrypt = require('bcrypt');
const cors = require('cors'); 
const bodyParser = require('body-parser');

// Dependências Knex/DB (MANTIDAS APENAS PARA ESTRUTURA)
const knex = require('knex')(require('./knexfile').development);

require('dotenv').config(); 

const app = express();
const port = 3000;

// Configuração do CORS
app.use(cors({
    origin: 'http://localhost:5173', 
    credentials: true,
}));

// Middlewares
app.use(bodyParser.json());
app.use(express.json()); 

// ------------------------------------
// MOCK DATA (Simulação do Banco de Dados em memória)
// ------------------------------------
const mockUsers = [
    // Senha '123456' hashada
    { id: 1, email: 'teste@exemplo.com', password_hash: '$2b$10$gM.q8d1bQ/s3.7yW8kS0v.eC2gT4L7D9X.x/rJ0X9R6J8A0/vV1u', display_name: 'Usuário Teste' },
]; 
// ------------------------------------

// ------------------------------------
// DADOS MOCK PARA CORREÇÃO MONETÁRIA (Simulação do INPC)
// ------------------------------------
const mockIndex = {
    '2020-07': 1.250, 
    '2020-08': 1.245, 
    '2020-09': 1.240,
    '2019-12': 1.350,
    '2020-01': 1.340,
    '2010-01': 2.500, // Exemplo de um índice antigo
    // A chave é YYYY-MM. O valor é o fator de correção.
};

// Função para simular a aplicação da correção monetária
const applyMonetaryCorrection = (value, competencia) => {
    if (!value || !competencia) return 0;
    
    // Competência está em formato YYYY-MM-DD (primeiro dia do mês). Extrai YYYY-MM.
    const monthYear = competencia.substring(0, 7);
    
    // Busca o fator de correção na tabela mockada
    const index = mockIndex[monthYear]; 

    // Se houver índice, aplica; se não, retorna o valor original sem correção (fator 1.0)
    if (index) {
        return value * index;
    }
    
    // Se a competência não estiver na nossa lista, para fins de demonstração, retorna o valor original.
    return value; 
};
// ------------------------------------

// --- Configuração do Express Session ---
app.use(session({
    secret: process.env.SESSION_SECRET || 'chave_secreta_padrao_muito_forte', 
    resave: false, 
    saveUninitialized: false, 
    cookie: { 
        maxAge: 24 * 60 * 60 * 1000, 
        secure: false 
    } 
}));

// --- Configuração do Passport ---
app.use(passport.initialize());
app.use(passport.session()); 

// Middleware para verificar se o usuário está logado
function isAuthenticated(req, res, next) {
    if (req.isAuthenticated()) {
        return next();
    }
    res.status(401).send('Acesso não autorizado. Por favor, faça login.');
}

// ------------------------------------
// ESTRATÉGIAS DO PASSPORT
// ------------------------------------

// 1. Local Strategy (Login Tradicional)
passport.use(new LocalStrategy({
    usernameField: 'email'
},
async (email, password, done) => {
    try {
        const user = mockUsers.find(u => u.email === email);
        if (!user) {
            return done(null, false, { message: 'Email não cadastrado.' });
        }
        const match = await bcrypt.compare(password, user.password_hash);
        if (!match) {
            return done(null, false, { message: 'Senha incorreta.' });
        }
        return done(null, user);
    } catch (err) {
        return done(err);
    }
}));


// 2. Google Strategy (SSO)
passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.CALLBACK_URL
},
function(accessToken, refreshToken, profile, done) {
    return done(null, profile);
}));


// --- SERIALIZE / DESERIALIZE ---
passport.serializeUser((user, done) => {
    done(null, user.id || user.google_id || user.sub); 
});

passport.deserializeUser(async (id, done) => {
    try {
        const user = mockUsers.find(u => u.id === id);
        if (user) {
            return done(null, user);
        }

        if (typeof id === 'string' && id.length > 10) { 
             return done(null, { id: id, display_name: 'Usuário Google (SSO)' });
        }
        
        done(null, false);
    } catch (err) {
        done(err);
    }
});


// ------------------------------------
// FUNÇÃO DE INICIALIZAÇÃO DE VÍNCULOS
// ------------------------------------

// Função que cria os vínculos mockados na sessão
function initializeMockVinculos(req) {
    if (!req.session.vinculos) {
        req.session.vinculos = [
            { 
                id: 101, 
                nome_empresa: 'Empresa Alpha Ltda.', 
                nome_cargo: 'Analista de Vendas', // NOVO
                tipo_regime: 'CLT', 
                ente_rpps: null,
                regime_rpps: null,
                data_migracao: null,
                data_inicio: '2010-01-15', 
                data_fim: '2020-06-30'
            },
            { 
                id: 102, 
                nome_empresa: 'Prefeitura de Teste', 
                nome_cargo: 'Professor Padrão 1', // NOVO
                tipo_regime: 'RPPS', 
                ente_rpps: 'Município de Teste',
                regime_rpps: 'Integralidade e Paridade', // NOVO
                data_migracao: null,
                data_inicio: '2020-07-01', 
                data_fim: '' 
            }
        ];
    }
}


// ------------------------------------
// ROTAS DE AUTENTICAÇÃO
// ------------------------------------

// Rota de Cadastro (Mockada)
app.post('/auth/register', express.json(), async (req, res) => {
    const { email, password, name } = req.body;
    if (mockUsers.find(u => u.email === email)) {
        return res.status(409).json({ message: 'Email já cadastrado.' });
    }
    const password_hash = await bcrypt.hash(password, 10);
    const newId = mockUsers.length + 1;
    mockUsers.push({ id: newId, email, password_hash, display_name: name || email.split('@')[0] });
    res.status(201).json({ message: 'Usuário cadastrado com sucesso!', userId: newId });
});


// Rota de Login Tradicional
app.post('/auth/login', express.json(), 
    passport.authenticate('local', { 
        failureRedirect: 'http://localhost:5173/?login=fail',
        failureMessage: true
    }),
    (req, res) => {
        initializeMockVinculos(req); // Inicializa Vínculos na Sessão
        res.redirect('http://localhost:5173/dashboard');
    }
);


// Rota para iniciar o login com Google
app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

// Rota de Callback (o Google redireciona para cá)
app.get('/auth/google/callback', 
  passport.authenticate('google', { failureRedirect: 'http://localhost:5173/' }),
  (req, res) => {
    initializeMockVinculos(req); // Inicializa Vínculos na Sessão
    res.redirect('http://localhost:5173/dashboard'); 
  }
);


// Rota de Logout
app.get('/auth/logout', (req, res, next) => {
    req.logout((err) => {
        if (err) { return next(err); }
        req.session.destroy(() => {
            res.clearCookie('connect.sid'); 
            res.redirect('http://localhost:5173/'); 
        });
    });
});


// Rota de Welcome (Verifica Sessão e Retorna Nome)
app.get('/welcome', isAuthenticated, (req, res) => {
    const displayName = req.user.display_name || req.user.displayName || 'Usuário'; 
    return res.send(`Bem-vindo, ${displayName}!`);
});


// ------------------------------------
// ROTAS DA API (VÍNCULOS)
// ------------------------------------

// Rota para listar todos os Vínculos do usuário logado
app.get('/api/vinculos', isAuthenticated, async (req, res) => {
    const vinculos = req.session.vinculos || [];
    // Simula a ordenação do DB (data mais recente primeiro)
    vinculos.sort((a, b) => new Date(b.data_inicio) - new Date(a.data_inicio));
    res.status(200).json(vinculos);
});

// Rota de Obter Vínculo por ID (GET /api/vinculos/:id)
app.get('/api/vinculos/:id', isAuthenticated, (req, res) => {
    const vinculoId = parseInt(req.params.id);
    const vinculo = (req.session.vinculos || []).find(v => v.id === vinculoId);

    if (vinculo) {
        res.json(vinculo);
    } else {
        res.status(404).json({ message: 'Vínculo não encontrado' });
    }
});

// Rota de Criação de Vínculo (POST /api/vinculos)
app.post('/api/vinculos', isAuthenticated, (req, res) => {
    const novoVinculoData = req.body;
    
    const newId = (req.session.vinculos || []).reduce((max, vinculo) => Math.max(max, vinculo.id), 0) + 1;

    const novoVinculo = {
        id: newId,
        nome_empresa: novoVinculoData.nome_empresa,
        nome_cargo: novoVinculoData.nome_cargo, // NOVO
        tipo_regime: novoVinculoData.tipo_regime,
        ente_rpps: novoVinculoData.ente_rpps || null,
        regime_rpps: novoVinculoData.regime_rpps || null,
        data_migracao: novoVinculoData.data_migracao || null,
        data_inicio: novoVinculoData.data_inicio,
        data_fim: novoVinculoData.data_fim || null,
    };
    
    if (!req.session.vinculos) req.session.vinculos = [];
    req.session.vinculos.push(novoVinculo);
    
    res.status(201).json(novoVinculo);
});

// Rota de Edição de Vínculo (PUT /api/vinculos/:id)
app.put('/api/vinculos/:id', isAuthenticated, (req, res) => {
    const vinculoId = parseInt(req.params.id);
    const updatedData = req.body;
    
    const index = (req.session.vinculos || []).findIndex(v => v.id === vinculoId);

    if (index !== -1) {
        // Atualiza os dados, garantindo os novos campos
        req.session.vinculos[index] = { 
            id: vinculoId,
            nome_empresa: updatedData.nome_empresa,
            nome_cargo: updatedData.nome_cargo, // NOVO
            tipo_regime: updatedData.tipo_regime,
            ente_rpps: updatedData.ente_rpps || null,
            regime_rpps: updatedData.regime_rpps || null,
            data_migracao: updatedData.data_migracao || null,
            data_inicio: updatedData.data_inicio,
            data_fim: updatedData.data_fim || null,
        };
        
        res.json(req.session.vinculos[index]);
    } else {
        res.status(404).json({ message: 'Vínculo não encontrado' });
    }
});

// Rota de Exclusão de Vínculo (DELETE /api/vinculos/:id)
app.delete('/api/vinculos/:id', isAuthenticated, (req, res) => {
    const vinculoId = parseInt(req.params.id);
    
    // Encontra o índice do vínculo no array de sessão
    const initialLength = req.session.vinculos ? req.session.vinculos.length : 0;
    
    // Filtra e remove o vínculo com o ID correspondente
    req.session.vinculos = (req.session.vinculos || []).filter(v => v.id !== vinculoId);

    if (req.session.vinculos.length < initialLength) {
        // Se o tamanho diminuiu, o vínculo foi removido com sucesso
        res.status(204).send(); // 204 No Content é o status padrão para sucesso na exclusão
    } else {
        // Se o ID não foi encontrado
        res.status(404).json({ message: 'Vínculo não encontrado ou já excluído.' });
    }
});

// --- Inicialização do Servidor ---
app.listen(port, () => {
  console.log(`Servidor rodando em http://localhost:${port}`);
});