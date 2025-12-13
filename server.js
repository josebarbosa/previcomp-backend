// server.js

const express = require('express');
const passport = require('passport');
const session = require('express-session');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const LocalStrategy = require('passport-local').Strategy;
const bcrypt = require('bcrypt');
const cors = require('cors'); 
const bodyParser = require('body-parser');

// INCLUI KNEX
const knex = require('knex')(require('./knexfile').development); 

require('dotenv').config(); 

const app = express();
const port = 3000;

app.use(cors({ origin: 'http://localhost:5173', credentials: true }));
app.use(bodyParser.json());
app.use(express.json()); 

// ------------------------------------
// DADOS MOCK (APENAS PARA AUTENTICAÇÃO E ÍNDICES)
// ------------------------------------
const mockIndex = {
    '2020-07': 1.250, '2020-08': 1.245, '2020-09': 1.240,
    '2020-10': 1.230, '2020-11': 1.220, '2020-12': 1.210,
    '2020-13': 1.210, 
    '2019-12': 1.350, '2019-13': 1.350,
    '2020-01': 1.340,
    '2010-01': 2.500, 
};

const applyMonetaryCorrection = (value, competencia) => {
    if (!value || !competencia) return 0;
    
    const monthYear = competencia.substring(0, 7);
    const index = mockIndex[monthYear]; 

    if (index) {
        return value * index;
    }
    
    return value; 
};

// ------------------------------------
// FUNÇÃO DE GERAÇÃO DE COMPETÊNCIAS (FIX REFORÇADO)
// ------------------------------------

/**
 * Gera uma lista de competências mensais (AAAA-MM-01) e 13º (AAAA-13-01)
 * no intervalo entre dataInicio e dataFim (inclusivos), usando comparação 
 * de ano/mês para evitar erro de limite de data.
 */
function generateCompetences(dataInicio, dataFim) {
    const start = new Date(dataInicio + 'T00:00:00');
    
    // Define o mês e ano final (index 0-11)
    let endYear = new Date().getFullYear();
    let endMonthIndex = new Date().getMonth(); 

    if (dataFim) {
        const endDateObj = new Date(dataFim + 'T00:00:00');
        endYear = endDateObj.getFullYear();
        endMonthIndex = endDateObj.getMonth();
    }
    
    let current = new Date(start.getFullYear(), start.getMonth(), 1);
    const competences = [];
    let lastThirteenthAddedYear = null; 

    while (true) {
        const currentYear = current.getFullYear();
        const currentMonthIndex = current.getMonth(); 

        // Condição de parada: Se o ano atual for maior que o final, OU 
        // se o ano for igual e o mês atual for maior que o final.
        if (currentYear > endYear || (currentYear === endYear && currentMonthIndex > endMonthIndex)) {
            break; 
        }

        // Adiciona a competência mensal
        const year = currentYear;
        const month = currentMonthIndex + 1;
        const comp = `${year}-${String(month).padStart(2, '0')}-01`;
        competences.push(comp);

        // Adiciona o 13º (competência 13)
        if (month === 12 && year !== lastThirteenthAddedYear) {
            competences.push(`${year}-13-01`);
            lastThirteenthAddedYear = year;
        }

        // Avança para o próximo mês (garantindo que o dia seja sempre 1)
        current.setMonth(currentMonthIndex + 1, 1);
    }
    
    return competences;
}

// ------------------------------------

// --- Configuração do Express Session ---
app.use(session({
    secret: process.env.SESSION_SECRET || 'chave_secreta_padrao_muito_forte', 
    resave: false, saveUninitialized: false, 
    cookie: { maxAge: 24 * 60 * 60 * 1000, secure: false } 
}));

// --- Configuração do Passport ---
app.use(passport.initialize());
app.use(passport.session()); 

function isAuthenticated(req, res, next) {
    if (req.isAuthenticated()) { return next(); }
    res.status(401).send('Acesso não autorizado. Por favor, faça login.');
}

// ... (Estratégias Local e Google)
passport.use(new LocalStrategy({ usernameField: 'email' }, async (email, password, done) => {
    try {
        const user = await knex('users').where({ email: email }).first(); 
        if (!user) { return done(null, false, { message: 'Email não cadastrado.' }); }
        
        const match = await bcrypt.compare(password, user.password_hash);
        if (!match) { return done(null, false, { message: 'Senha incorreta.' }); }
        
        return done(null, user);
    } catch (err) {
        return done(err);
    }
}));

passport.use(new GoogleStrategy({ clientID: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, callbackURL: process.env.CALLBACK_URL }, function(accessToken, refreshToken, profile, done) {
    return done(null, profile);
}));

passport.serializeUser((user, done) => { done(null, user.id || user.google_id || user.sub); });

passport.deserializeUser(async (id, done) => {
    try {
        const user = await knex('users').where({ id: id }).first();
        if (user) { 
            return done(null, user); 
        }

        if (typeof id === 'string' && id.length > 10) { 
            const customDisplayName = "José Barbosa"; 
            return done(null, { id: id, display_name: customDisplayName }); 
        }
        
        done(null, false);
    } catch (err) {
        done(err);
    }
});


// ------------------------------------
// ROTAS DE AUTENTICAÇÃO
// ------------------------------------

app.post('/auth/register', express.json(), async (req, res) => { /* ... */ });
app.post('/auth/login', express.json(), passport.authenticate('local', { failureRedirect: 'http://localhost:5173/?login=fail', failureMessage: true }), (req, res) => { res.redirect('http://localhost:5173/dashboard'); });
app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }));
app.get('/auth/google/callback', passport.authenticate('google', { failureRedirect: 'http://localhost:5173/' }), (req, res) => { res.redirect('http://localhost:5173/dashboard'); });
app.get('/auth/logout', (req, res, next) => { 
    req.logout(function(err) {
        if (err) { return next(err); }
        req.session.destroy(); 
        res.clearCookie('connect.sid'); 
        res.send('Logout successful');
    });
});
app.get('/welcome', isAuthenticated, (req, res) => { 
    res.send(`Bem-vindo, ${req.user.display_name || req.user.email || 'Usuário'}!`);
});


// ------------------------------------
// ROTAS DA API (USANDO KNEX)
// ------------------------------------

// Rota para listar Vínculos
app.get('/api/vinculos', isAuthenticated, async (req, res) => {
    try {
        const vinculos = await knex('vinculos').where('userId', req.user.id);
        res.status(200).json(vinculos);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Erro ao buscar vínculos no DB.' });
    }
});

// Rota de Obter Vínculo por ID
app.get('/api/vinculos/:id', isAuthenticated, async (req, res) => {
    const vinculoId = parseInt(req.params.id);
    try {
        const vinculo = await knex('vinculos')
            .where({ id: vinculoId, userId: req.user.id })
            .first();

        if (vinculo) {
            res.status(200).json(vinculo);
        } else {
            res.status(404).json({ message: 'Vínculo não encontrado.' });
        }
    } catch (err) {
        res.status(500).json({ message: 'Erro ao buscar vínculo no DB.' });
    }
});

// Rota de Criação de Vínculo
app.post('/api/vinculos', isAuthenticated, async (req, res) => {
    const newVinculo = { ...req.body, userId: req.user.id };
    
    try {
        const [newId] = await knex('vinculos').insert(newVinculo);
        res.status(201).json({ message: 'Vínculo criado com sucesso!', id: newId });
    } catch (err) {
        res.status(500).json({ message: 'Erro ao criar vínculo no DB.' });
    }
});

// Rota de Edição de Vínculo
app.put('/api/vinculos/:id', isAuthenticated, async (req, res) => {
    const vinculoId = parseInt(req.params.id);
    
    try {
        const updatedCount = await knex('vinculos')
            .where({ id: vinculoId, userId: req.user.id })
            .update(req.body);

        if (updatedCount > 0) {
            res.status(200).json({ message: 'Vínculo atualizado com sucesso!' });
        } else {
            res.status(404).json({ message: 'Vínculo não encontrado.' });
        }
    } catch (err) {
        res.status(500).json({ message: 'Erro ao atualizar vínculo no DB.' });
    }
});

// Rota de Exclusão de Vínculo
app.delete('/api/vinculos/:id', isAuthenticated, async (req, res) => { 
    const vinculoId = parseInt(req.params.id);
    
    try {
        const deletedCount = await knex('vinculos')
            .where({ id: vinculoId, userId: req.user.id })
            .del();

        if (deletedCount > 0) {
            res.status(204).send(); 
        } else {
            res.status(404).json({ message: 'Vínculo não encontrado ou já excluído.' });
        }
    } catch (err) {
        res.status(500).json({ message: 'Erro ao excluir vínculo no DB.' });
    }
});


// Rota para listar Contribuições de um Vínculo
app.get('/api/vinculos/:id/contribuicoes', isAuthenticated, async (req, res) => {
    const vinculoId = parseInt(req.params.id);
    
    try {
        const contribuicoes = await knex('contribuicoes')
            .where('vinculoId', vinculoId)
            .orderBy('competencia', 'asc');
            
        res.status(200).json(contribuicoes);
    } catch (err) {
        res.status(500).json({ message: 'Erro ao buscar contribuições no DB.' });
    }
});

// Rota para adicionar/atualizar Contribuições EM LOTE
app.post('/api/vinculos/:id/contribuicoes', isAuthenticated, async (req, res) => {
    const vinculoId = parseInt(req.params.id);
    const contributionsToAdd = Array.isArray(req.body) ? req.body : [req.body]; 
    
    try {
        const baseVinculo = await knex('vinculos').where({ id: vinculoId, userId: req.user.id }).first();
        if (!baseVinculo) {
            return res.status(404).json({ message: 'Vínculo não encontrado ou não pertence ao usuário.' });
        }
        
        const tipoRegime = baseVinculo.tipo_regime === 'CLT' ? 'RGPS' : 'RPPS';
        
        // Excluir e Inserir (Upsert simplificado) - Apenas dados com valor > 0
        const dataToInsert = contributionsToAdd
            .filter(data => data.valor_contribuicao && parseFloat(data.valor_contribuicao) > 0)
            .map(data => ({
                vinculoId: vinculoId,
                competencia: data.competencia, 
                valor_contribuicao: data.valor_contribuicao,
                tipo: tipoRegime
            }));

        // Limpa todas as contribuições existentes
        await knex('contribuicoes').where('vinculoId', vinculoId).del();
        
        if (dataToInsert.length > 0) {
            await knex('contribuicoes').insert(dataToInsert);
        }

        res.status(200).json({ message: `${dataToInsert.length} contribuições salvas/atualizadas.`, savedCount: dataToInsert.length });
    } catch (err) {
        console.error("Erro ao salvar contribuições:", err);
        res.status(500).json({ message: 'Erro ao salvar contribuições no DB.' });
    }
});


// Rota para gerar Contribuições para um Vínculo
app.post('/api/vinculos/:id/contribuicoes/generate', isAuthenticated, async (req, res) => {
    const vinculoId = parseInt(req.params.id);
    
    try {
        const vinculo = await knex('vinculos').where({ id: vinculoId, userId: req.user.id }).first();
        
        if (!vinculo) {
            return res.status(404).json({ message: 'Vínculo não encontrado ou não pertence ao usuário.' });
        }

        if (!vinculo.data_inicio) {
            return res.status(400).json({ message: 'A Data de Início do vínculo é obrigatória para a geração.' });
        }

        const { data_inicio, data_fim } = vinculo;
        // Chama a função de geração CORRIGIDA
        const allCompetences = generateCompetences(data_inicio, data_fim);

        const tipoRegime = vinculo.tipo_regime === 'CLT' ? 'RGPS' : 'RPPS';
        
        // Busca competências já existentes no DB
        const existingCompetences = await knex('contribuicoes')
            .where('vinculoId', vinculoId)
            .select('competencia');
        
        const existingCompetencesMap = new Set(existingCompetences.map(c => c.competencia));

        const dataToInsert = [];
        
        // Filtra e prepara para inserção apenas as competências novas (valor 0.00)
        allCompetences.forEach(comp => {
            if (!existingCompetencesMap.has(comp)) {
                dataToInsert.push({
                    vinculoId: vinculoId,
                    competencia: comp,
                    valor_contribuicao: 0.00, 
                    tipo: tipoRegime
                });
            }
        });

        if (dataToInsert.length > 0) {
            await knex('contribuicoes').insert(dataToInsert);
        }

        res.status(200).json({ 
            message: `${dataToInsert.length} novas competências geradas e adicionadas.`, 
            generatedCount: dataToInsert.length
        });
    } catch (err) {
        console.error("Erro na geração de competências:", err);
        res.status(500).json({ message: 'Erro ao gerar competências no DB.' });
    }
});


// Rota para calcular a Média de Contribuições Corrigidas
app.get('/api/vinculos/:id/calculo/media', isAuthenticated, async (req, res) => {
    const vinculoId = parseInt(req.params.id);
    
    try {
        const vinculo = await knex('vinculos').where({ id: vinculoId, userId: req.user.id }).first();

        if (!vinculo) {
            return res.status(404).json({ message: 'Vínculo não encontrado.' });
        }

        const contribuicoes = await knex('contribuicoes')
            .where('vinculoId', vinculoId);

        if (contribuicoes.length === 0) {
            return res.status(200).json({ vinculo: vinculo.nome_empresa, total_competencias: 0, soma_corrigida: 0, media_corrigida: 0, detalhes: [] });
        }

        let somaCorrigida = 0;
        const detalhesCorrecao = contribuicoes.map(c => {
            const valorCorrigido = applyMonetaryCorrection(c.valor_contribuicao, c.competencia);
            somaCorrigida += valorCorrigido;

            return {
                competencia: c.competencia.substring(0, 7),
                valor_original: c.valor_contribuicao,
                // O fator é calculado com base no valor mockado
                fator_correcao: (valorCorrigido / c.valor_contribuicao).toFixed(3),
                valor_corrigido: valorCorrigido
            };
        });

        const mediaCorrigida = somaCorrigida / contribuicoes.length;

        res.status(200).json({
            vinculo: vinculo.nome_empresa,
            total_competencias: contribuicoes.length,
            soma_corrigida: somaCorrigida,
            media_corrigida: mediaCorrigida,
            detalhes: detalhesCorrecao
        });
    } catch (err) {
         res.status(500).json({ message: 'Erro ao calcular média no DB.' });
    }
});


// --- Inicialização do Servidor ---
app.listen(port, () => {
  console.log(`Servidor rodando em http://localhost:${port}`);
});