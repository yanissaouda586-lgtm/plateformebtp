
    lucide.createIcons();

    document.addEventListener('alpine:init', () => {
      Alpine.data('cgcApp', function () {
        return {
          // Core State
          currentUser: this.$persist ? this.$persist(null) : null,
          currentTenant: this.$persist ? this.$persist(null) : null,
          confirmData: { isOpen: false, message: "", onConfirm: null },

          // UI Navigation
          currentView: this.$persist ? this.$persist('dashboard') : 'dashboard',
          mobileMenuOpen: false,
          timeString: '00:00:00',
          safetyLevel: 100,
          searchOpen: false,
          searchQuery: '',
          isOnline: navigator.onLine,
          notifOpen: false,
          notifications: this.$persist ? this.$persist([]) : [],

          // Form states
          loginEmail: '',
          loginPassword: '',
          forgotEmail: '',
          registerData: { firstName: '', lastName: '', email: '', password: '', confirmPassword: '', role: 'admin' },
          loginStep: 1,
          loginError: false,

          // Config state
          companyProfile: this.$persist ? this.$persist(null) : null,
          setupWizardStep: 1,
          setupData: { name: '', currency: '?', vat: 20 },

          projectViewMode: 'grid',
          projectFilter: 'all',
          incidentFilter: 'all',
          matrixFilter: null,
          toasts: [],

          // Data Stores (API Driven)
          projects: [],
          incidents: [],
          tasks: {},
          budget: {},
          teams: {},
          audit: [],
          mediaItems: [],

          isDrawing: false,
          is_loading_api: false,
          chatBotOpen: false,
          chatMessages: [{ role: 'bot', content: 'Bonjour, je suis Dialg\'IA. Que puis-je faire pour vous sur ce projet ?' }],
          chatInput: '',
          isDictating: false,
          recognition: null,
          ctx: null,

          companies: [
            { slug: 'cgc', name: 'CGC Engineering ' },
            { slug: 'ben-scholtes', name: 'Ben-Scholtes S.A.' },
            { slug: 'felix-giorgetti', name: 'Félix Giorgetti S.é r.l.' }
          ],

          systemUsers: this.$persist([
            { id: 'usr_admin', email: 'admin@cgc.corp', password: 'admin', first_name: 'Jean', last_name: 'Dupont', role: 'admin', tenant_id: 'cgc', avatar: 'https://ui-avatars.com/api/?name=Jean+Dupont&background=00baff&color=fff' },
            { id: 'usr_op', email: 'op@cgc.corp', password: 'op', first_name: 'Marc', last_name: 'Tech', role: 'operator', tenant_id: 'cgc', avatar: 'https://ui-avatars.com/api/?name=Marc+Tech&background=222&color=fff' },
            { id: 'usr_qse', email: 'qse@cgc.corp', password: 'qse', first_name: 'Lucie', last_name: 'Sécu', role: 'security', tenant_id: 'cgc', avatar: 'https://ui-avatars.com/api/?name=Lucie+Secu&background=FF5500&color=fff' }
          ]),

          get viewTitle() {
            const map = {
              'dashboard': 'Tableau de bord', 'projects': 'Projets', 'project_detail': 'Détail Projet',
              'incidents': 'Sécurité & Incidents', 'teams': 'Annuaire Sous-traitants', 'media': 'Galerie Chantier',
              'profile': 'Profil Utilisateur', 'archives': 'Archives Système'
            };
            return map[this.currentView] || 'Vue système';
          },

          seedDummyData() {
            this.projects = [
              { id: 'PRJ-1011', name: 'Tour Alto - La Défense', client: 'SCPI', location: 'Paris La Défense', status: 'en_cours', dates: 'Sept 2024 - Dec 2025', progress: 45, budget_total: 12500000 },
              { id: 'PRJ-2993', name: 'Rénovation Lycée Molière', client: 'Région IDF', location: 'Paris 16ème', status: 'a_faire', dates: 'Jan 2025 - Aout 2025', progress: 0, budget_total: 4200000 },
              { id: 'PRJ-8842', name: 'Extension Hôpital Nord', client: 'AP-HP', location: 'Marseille', status: 'retard', dates: 'Fev 2024 - Juin 2026', progress: 32, budget_total: 35000000 }
            ];
            this.incidents = [
              { id: 'INC-772', project_id: 'PRJ-1011', type: 'securite', title: 'Chute de matériel', severity: 'grave', status: 'ouvert', prob: 4, impact: 4, occurred_at: new Date().toISOString() },
              { id: 'INC-889', project_id: 'GLOBAL', type: 'environnement', title: 'Fuite hydrocarbure dépôt', severity: 'critique', status: 'ouvert', occurred_at: new Date().toISOString() }
            ];
            this.budget = {
              'PRJ-1011': [{ id: 'B-1', label: 'Gros Oeuvre', category: 'General', amount_previsionnel: 5000000, amount_reel: 2100000 }],
              'PRJ-2993': [{ id: 'B-2', label: 'Démolition', category: 'General', amount_previsionnel: 800000, amount_reel: 50000 }]
            };
            this.tasks = {
              'PRJ-1011': [
                { id: 'T-1', title: 'Fondations Profondes', start_date: '2024-09-01', end_date: '2024-11-15', status: 'termine', progress_percent: 100 },
                { id: 'T-2', title: 'Élévation Noyau Central', start_date: '2024-11-20', end_date: '2025-04-10', status: 'en_cours', progress_percent: 40, priority: 'high', subtasks: [] }
              ]
            };
            this.teams = {
              'PRJ-1011': [
                { id: 'TM-1', company_name: 'BatiStructure', specialty: 'Gros Oeuvre', members: [{ id: 'M1', name: 'Jean', role: 'Chef' }, { id: 'M2', name: 'Marc', role: 'Ouvrier' }] }
              ]
            };
            this.logAction('SYS_SEED', 'Jeu de données système initialisé.');
          },

          async apiCall(endpoint, method = 'GET', body = null) {
            this.is_loading_api = true;
            const opts = { method, headers: {} };
            const token = localStorage.getItem('cgc_access_token');
            if (token) opts.headers['Authorization'] = `Bearer ${token}`;

            if (body) {
              opts.headers['Content-Type'] = 'application/json';
              opts.body = JSON.stringify(body);
            }

            try {
              const res = await fetch(endpoint, opts);
              if (!res.ok) {
                if (res.status === 401 || res.status === 403) {
                  this.logout();
                  throw new Error("Session expirée, veuillez vous reconnecter.");
                }
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || `Erreur Serveur: ${res.status}`);
              }
              return await res.json();
            } catch (err) {
              this.showToast(err.message, 'error');
              throw err;
            } finally {
              this.is_loading_api = false;
            }
          },

          async submitChatMessage() {
            if (!this.chatInput.trim()) return;
            const userText = this.chatInput.trim();
            this.chatInput = '';

            // Add User Message
            this.chatMessages.push({ role: 'user', content: userText });

            // Add Loading Placeholder
            const loadingIdx = this.chatMessages.push({ role: 'bot', content: '', loading: true }) - 1;

            // Scroll to bottom
            this.$nextTick(() => {
              if (this.$refs.chatMessages) this.$refs.chatMessages.scrollTop = this.$refs.chatMessages.scrollHeight;
            });

            try {
              const body = {
                message: userText,
                project_id: this.selectedProjectId || null,
                context: {
                  current_view: this.currentView,
                  user: this.currentUser ? this.currentUser.first_name : 'Invité'
                }
              };

              const response = await this.apiCall('/api/ai/chat', 'POST', body);

              // Replace loading message with real response
              this.chatMessages[loadingIdx] = { role: 'bot', content: response.reply || 'Désolé, je n\'ai pas pu formuler de réponse.' };
            } catch (err) {
              this.chatMessages[loadingIdx] = { role: 'bot', content: '❌ Erreur de connexion avec le serveur IA.' };
            }

            // Scroll to bottom again
            this.$nextTick(() => {
              if (this.$refs.chatMessages) this.$refs.chatMessages.scrollTop = this.$refs.chatMessages.scrollHeight;
            });
          },

          async loadInitialData() {
            if (!localStorage.getItem('cgc_access_token')) return;
            try {
              // Fetch base projects
              this.projects = await this.apiCall('/api/projects');
              this.incidents = await this.apiCall('/api/incidents');

              const fetchedTasks = {};
              const fetchedBudget = {};
              const fetchedTeams = {};

              // Fetch nested collections for each project
              for (const p of this.projects) {
                fetchedTasks[p.id] = await this.apiCall(`/api/projects/${p.id}/tasks`);
                fetchedBudget[p.id] = await this.apiCall(`/api/projects/${p.id}/budget`);
                fetchedTeams[p.id] = await this.apiCall(`/api/projects/${p.id}/teams`);

                // Fetch team members based on team IDs dynamically (to populate nested structures if needed)
                for (const t of fetchedTeams[p.id]) {
                  t.members = await this.apiCall(`/api/teams/${t.id}/members`);
                }
              }

              this.tasks = fetchedTasks;
              this.budget = fetchedBudget;
              this.teams = fetchedTeams;

            } catch (err) {
              console.error("Failed to load backend data", err);
            }
          },

          initApp() {
            if (localStorage.getItem('cgc_access_token')) {
              this.loadInitialData();
              this.connectWebSocket();
            }
            // Seeding disabled for Phase 4 (Cold Start Requirement)
            // if (this.projects.length === 0) {
            //   this.seedDummyData();
            // }

            // IndexedDB init for media
            localforage.config({ name: 'CGCEngineering', storeName: 'media_gallery' });
            localforage.getItem('mediaItems').then(val => {
              if (val) this.mediaItems = val;
            }).catch(e => console.error("LocalForage Load Error:", e));

            this.$watch('mediaItems', (val) => {
              localforage.setItem('mediaItems', val).catch(e => console.error("LocalForage Save Error:", e)).catch(e => this.logAction("SYS_ERROR", "Données non sauvegardées: " + e.message));
            });

            this.startClock();
            this.initSessionManager();

            this.$watch('projects', () => {
              if (this.currentView === 'dashboard') setTimeout(() => this.renderCharts(), 100);
            });
            this.$watch('tasks', () => {
              if (this.currentView === 'calendar') setTimeout(() => this.buildCalendar(), 100);
            });

            this.$watch('currentView', () => {
              this.syncToHash();
              document.title = `CGC | ${this.viewTitle}`;
              this.$nextTick(() => {
                gsap.fromTo('main .glass-panel', { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, stagger: 0.05, ease: 'power2.out', clearProps: 'all' });
              });
            });
            this.$watch('projectTab', () => this.syncToHash());
            this.$watch('selectedProjectId', () => this.syncToHash());

            window.addEventListener('hashchange', () => this.syncFromHash());
            this.syncFromHash();
            window.addEventListener('online', () => this.isOnline = true);
            window.addEventListener('offline', () => this.isOnline = false);
            this.$watch('searchOpen', (val) => {
              if (val) setTimeout(() => { if (this.$refs.searchInput) this.$refs.searchInput.focus(); }, 100);
              else this.searchQuery = '';
            });
            window.addEventListener('keydown', (e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                e.preventDefault();
                this.searchOpen = true;
              }
            });

            this.$watch('activeModal', (val) => {
              if (val) setTimeout(() => lucide.createIcons(), 50);
            });
            this.$watch('projectTab', (val) => {
              if (val === 'budget') setTimeout(() => this.renderProjectCharts(), 100);
            });
            this.$nextTick(() => { this.renderCharts(); }); // Call renderCharts after Alpine initializes
          },

          startClock() {
            setInterval(() => {
              const now = new Date();
              this.timeString = now.toLocaleTimeString('fr-FR');
            }, 1000);
          },

          initSessionManager() {
            let lastActivity = Date.now();
            const activityHandler = () => { lastActivity = Date.now(); };
            window.addEventListener('mousemove', activityHandler);
            window.addEventListener('keydown', activityHandler);
            window.addEventListener('click', activityHandler);
            window.addEventListener('scroll', activityHandler);

            setInterval(() => {
              if (!this.currentUser) return;
              const idleTime = Date.now() - lastActivity;
              if (idleTime > 15 * 60 * 1000) { // 15 mins timeout
                lastActivity = Date.now(); // reset to prevent loop
                this.logout();
                this.showToast('Session expirée pour cause d\'inactivité (15m)', 'error');
              }
            }, 60000); // check every minute
          },

          connectWebSocket() {
            if (!this.currentUser || !this.currentTenant) return;
            const token = localStorage.getItem('cgc_access_token');
            if (!token) return;

            const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            const wsUrl = `${protocol}//${window.location.host}/ws/${this.currentTenant.slug}/${this.currentUser.id}?token=${token}`;

            try {
              if (this.ws) this.ws.close();
              this.ws = new WebSocket(wsUrl);

              this.ws.onmessage = (event) => {
                try {
                  const data = JSON.parse(event.data);
                  if (data.type === 'notification') {
                    this.notifications.unshift({
                      id: 'notif-' + Date.now(),
                      title: data.title || 'Notification Système',
                      message: data.message || '',
                      time: new Date().toISOString(),
                      read: false,
                      type: data.level || 'info'
                    });
                    this.showToast(data.title, data.level || 'info');
                    if (data.level === 'warning' || data.level === 'error') {
                      // Trigger a soft refresh of incidents if a critical alert comes in
                      this.apiCall('/api/incidents').then(res => this.incidents = res).catch(e => console.error(e));
                    }
                  }
                } catch (e) { }
              };

              this.ws.onclose = () => {
                // Auto-reconnect logic if still logged in
                if (this.currentUser) {
                  setTimeout(() => this.connectWebSocket(), 5000);
                }
              };
            } catch (e) {
              console.error("WebSocket setup failed", e);
            }
          },

          syncToHash() {
            if (this.currentView === 'project_detail' && this.selectedProjectId) {
              window.location.hash = `project/${this.selectedProjectId}/${this.projectTab}`;
            } else {
              window.location.hash = this.currentView;
            }
          },

          syncFromHash() {
            const hash = window.location.hash.replace('#', '');
            if (!hash) { this.currentView = 'dashboard'; return; }
            const parts = hash.split('/');
            if (parts[0] === 'project' && parts[1]) {
              this.selectedProjectId = parts[1];
              this.projectTab = parts[2] || 'overview';
              this.currentView = 'project_detail';
            } else {
              const validViews = ['dashboard', 'projects', 'incidents', 'teams', 'media', 'profile', 'archives'];
              if (validViews.includes(parts[0])) this.currentView = parts[0];
            }
          },

          renderCharts() {
            if (!document.getElementById('globalFinanceChart')) return;
            if (window.globalFinanceChartInstance) {
              window.globalFinanceChartInstance.destroy();
            }

            const ctx = document.getElementById('globalFinanceChart').getContext('2d');

            // Gather global budget data logic
            let totalPrev = 0; let totalReel = 0;
            Object.keys(this.budget).forEach(pid => {
              const p = this.projects.find(x => x.id === pid && !x.archived);
              if (p) {
                this.budget[pid].forEach(b => {
                  totalPrev += parseFloat(b.amount_previsionnel || 0);
                  totalReel += parseFloat(b.amount_reel || 0);
                });
              }
            });

            window.globalFinanceChartInstance = new Chart(ctx, {
              type: 'bar',
              data: {
                labels: ['Budget Global Actif'],
                datasets: [
                  {
                    label: 'Prévisionnel',
                    data: [totalPrev],
                    backgroundColor: 'rgba(255, 255, 255, 0.1)',
                    borderColor: 'rgba(255, 255, 255, 0.3)',
                    borderWidth: 1
                  },
                  {
                    label: 'Réel Engagé',
                    data: [totalReel],
                    backgroundColor: totalReel > totalPrev ? 'rgba(255, 85, 0, 0.8)' : 'rgba(234, 179, 8, 0.8)',
                    borderColor: totalReel > totalPrev ? '#FF5500' : '#eab308',
                    borderWidth: 1
                  }
                ]
              },
              options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { labels: { color: '#888' } }
                },
                scales: {
                  y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#888' } },
                  x: { grid: { display: false }, ticks: { color: '#888' } }
                }
              }
            });
          },

          renderProjectCharts() {
            if (!this.selectedProjectId || !document.getElementById('budgetPieChart')) return;
            const ctx = document.getElementById('budgetPieChart').getContext('2d');
            if (window.budgetPieChartInstance) window.budgetPieChartInstance.destroy();

            const bdg = this.budget[this.selectedProjectId] || [];
            if (bdg.length === 0) return;

            const categories = {};
            bdg.forEach(b => {
              const cat = b.category || 'Structuration';
              categories[cat] = (categories[cat] || 0) + parseFloat(b.amount_previsionnel || 0);
            });

            window.budgetPieChartInstance = new Chart(ctx, {
              type: 'doughnut',
              data: {
                labels: Object.keys(categories),
                datasets: [{
                  data: Object.values(categories),
                  backgroundColor: ['#eab308', '#FF5500', '#10B981', '#F59E0B', '#6366F1', '#EC4899', '#8B5CF6'],
                  borderWidth: 0
                }]
              },
              options: {
                responsive: true, maintainAspectRatio: false,
                plugins: { legend: { position: 'bottom', labels: { color: '#888', font: { size: 10 } } } }
              }
            });
          },

          exportCSV(type) {
            if (!this.selectedProjectId) return;
            const pName = (this.getCurrentProject()?.name || this.selectedProjectId).replace(/\s+/g, '_');

            let rows = [];
            if (type === 'budget') {
              const bdg = this.budget[this.selectedProjectId] || [];
              rows.push(['ID', 'Ligne', 'Type', 'Previsionnel', 'Reel', 'Marge']);
              bdg.forEach(b => rows.push([b.id, `"${b.label}"`, b.category, b.amount_previsionnel, b.amount_reel, b.amount_previsionnel - b.amount_reel]));
            } else if (type === 'tasks') {
              const tsk = this.tasks[this.selectedProjectId] || [];
              rows.push(['ID', 'Action', 'Debut', 'Fin', 'Progression', 'Statut']);
              tsk.forEach(t => rows.push([t.id, `"${t.title}"`, t.start, t.end, `${t.progress_percent}%`, t.status]));
            }

            let csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + rows.map(e => e.join(';')).join('\n');
            const encodedUri = encodeURI(csvContent);
            const link = document.createElement('a');
            link.setAttribute('href', encodedUri);
            link.setAttribute('download', `${type}_extract_${pName}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            this.logAction('EXPORT_CSV', `Extraction Data B2B (${type}) téléchargée.`);
          },

          exportProjectPDF() {
            this.showToast('Génération du PDF en cours...', 'info');
            const element = document.getElementById('project_detail_printable_area');
            if (!element) return;
            this.isGeneratingPDF = true;
            this.logAction('PDF_EXPORT', 'Génération du rapport B2B en cours...');

            // Ensure planning/budget/safety tabs are all visible for printing
            const originalTab = this.projectTab;

            const opt = {
              margin: 10,
              filename: `Rapport_Projet_${this.selectedProjectId}.pdf`,
              image: { type: 'jpeg', quality: 0.98 },
              html2canvas: { scale: 2, useCORS: true, backgroundColor: '#0A0A0C' },
              jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
              pagebreak: { mode: ['css', 'legacy', 'avoid-all'] }
            };

            html2pdf().set(opt).from(element).save().then(() => {
              this.isGeneratingPDF = false;
              this.logAction('PDF_SUCCESS', 'Rapport B2B généré avec succès.');
            }).catch(e => {
              this.isGeneratingPDF = false;
              this.logAction('PDF_ERROR', 'Erreur de génération PDF: ' + e);
            });
          },




          initMap(lat, lng) {
            if (window.projectLeafletMap) {
              window.projectLeafletMap.remove();
            }
            window.projectLeafletMap = L.map('project-map').setView([lat, lng], 16);
            L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
              attribution: 'Tiles &copy; Esri'
            }).addTo(window.projectLeafletMap);
            L.marker([lat, lng]).addTo(window.projectLeafletMap);
            setTimeout(() => {
              if (window.projectLeafletMap) {
                window.projectLeafletMap.invalidateSize();
              }
            }, 300);
          },

          async geocodeAddress(projectId) {
            const proj = this.projects.find(p => p.id === projectId);
            if (!proj || !proj.location) return;
            this.showToast('Recherche satellite en cours...', 'info');
            try {
              const url = 'https://nominatim.openstreetmap.org/search?format=json&q=' + encodeURIComponent(proj.location);
              const response = await fetch(url, { headers: { 'User-Agent': 'DialgIA-B2B-Demo/1.0' } });
              const data = await response.json();
              if (data.length > 0) {
                proj.lat = parseFloat(data[0].lat);
                proj.lng = parseFloat(data[0].lon);
                this.projects = [...this.projects];
                this.initMap(proj.lat, proj.lng);
                this.showToast('Coordonnées topographiques acquises.', 'success');
              } else {
                this.showToast('Impossible de satelliser cette adresse.', 'error');
              }
            } catch (e) {
              this.showToast('Erreur du service de géocodage.', 'error');
            }
          },

          async geocodeModalAddress() {
            if (!this.modalData.projectLocation) return;
            this.showToast('Recherche satellite en cours...', 'info');
            try {
              const url = 'https://nominatim.openstreetmap.org/search?format=json&q=' + encodeURIComponent(this.modalData.projectLocation);
              const response = await fetch(url, { headers: { 'User-Agent': 'DialgIA-B2B-Demo/1.0' } });
              const data = await response.json();
              if (data.length > 0) {
                this.modalData.lat = parseFloat(data[0].lat);
                this.modalData.lng = parseFloat(data[0].lon);
                this.showToast('Coordonnées trouvées et prêtes à être sauvegardées.', 'success');
              } else {
                this.showToast('Adresse introuvable.', 'error');
              }
            } catch (e) {
              this.showToast('API Nominatim injoignable.', 'error');
            }
          },

          recoverPassword() {
            if (!this.forgotEmail) return;
            const exists = Object.values(this.systemUsers).find(u => u.email === this.forgotEmail);
            if (exists) {
              this.showToast('Requête aboutie. Mot de passe associé : ' + exists.password, 'info');
              setTimeout(() => { this.closeModal(); this.loginEmail = this.forgotEmail; }, 1500);
            } else {
              this.showToast('Aucun profil Dialg\'IA associé à cet email.', 'error');
            }
          },

          async submitRegistration() {
            if (!this.registerData.email || !this.registerData.password || !this.registerData.firstName) {
              this.showToast('Veuillez remplir tous les champs obligatoires.', 'error');
              return;
            }
            if (this.registerData.password !== this.registerData.confirmPassword) {
              this.showToast('Les mots de passe ne correspondent pas.', 'error');
              return;
            }

            try {
              const body = {
                company_name: this.registerData.lastName || 'Entreprise Individuelle',
                company_slug: this.registerData.lastName.toLowerCase().replace(/[^a-z0-g]/gi, '') + Date.now().toString().slice(-4),
                first_name: this.registerData.firstName,
                last_name: this.registerData.lastName,
                email: this.registerData.email,
                password: this.registerData.password,
                phone: null
              };

              const tokens = await this.apiCall('/api/auth/register', 'POST', body);

              localStorage.setItem('cgc_access_token', tokens.access_token);
              localStorage.setItem('cgc_refresh_token', tokens.refresh_token);

              this.showToast('Compte créé avec succès ! Connexion en cours...', 'success');

              await this.postAuthLoad(tokens.access_token);

            } catch (e) {
              // Toast already shown in apiCall
            }
          },

          async authenticateUser() {
            let slug = this.loginEmail.split('@')[1];
            if (slug && slug.includes('.')) slug = slug.split('.')[0]; // basic guess

            try {
              const tokens = await this.apiCall('/api/auth/login', 'POST', {
                tenant_slug: slug || 'btp-demo', // fallback to demo for testing
                email: this.loginEmail,
                password: this.loginPassword
              });

              localStorage.setItem('cgc_access_token', tokens.access_token);
              localStorage.setItem('cgc_refresh_token', tokens.refresh_token);

              await this.postAuthLoad(tokens.access_token);
              this.showToast('Connexion SSP réussie', 'success');

            } catch (e) {
              // Toast shown in apiCall
            }
          },

          async postAuthLoad(token) {
            try {
              const me = await fetch('/api/auth/me', { headers: { 'Authorization': `Bearer ${token}` } }).then(r => r.json());
              this.currentUser = me;
              this.currentView = 'dashboard';
              this.logAction('USER_LOGIN', `Auth successful (${me.email})`);
              await this.loadInitialData(); // Load real data!
              this.connectWebSocket(); // Connect WS for live alerts
              this.closeModal();
            } catch (e) {
              this.logout();
            }
          },

          logout() {
            this.currentUser = null;
            this.currentTenant = null;
            this.projects = [];
            this.incidents = [];
            this.tasks = {};
            this.budget = {};
            this.teams = {};
            this.audit = [];
            localStorage.removeItem('cgc_access_token');
            localStorage.removeItem('cgc_refresh_token');
            this.currentView = 'dashboard'; // Will show login screen if not authed
          },

          hasRole(reqRole) {
            if (!this.currentUser) return false;
            const r = this.currentUser.role;
            if (r === 'admin') return true;
            if (r === 'operator' && reqRole === 'operator') return true;
            if (r === 'security' && reqRole === 'security') return true;
            return false;
          },

          getTotalWorkforce() {
            let count = 0;
            Object.values(this.teams).flat().forEach(team => {
              if (team.members) count += team.members.length;
            });
            return count;
          },

          getGlobalBudgetReel() {
            let total = 0;
            Object.values(this.budget).flat().forEach(b => {
              total += parseFloat(b.amount_reel || 0);
            });
            return total;
          },

          getDelayedTasksCount() {
            let count = 0;
            const now = new Date();
            Object.values(this.tasks).flat().forEach(t => {
              if (t.end_date && t.end_date !== '' && new Date(t.end_date) < now && (t.progress_percent || 0) < 100) count++;
            });
            return count;
          },

          getPendingValidationsCount() {
            return this.incidents.filter(i => i.status === 'cloture').length;
          },

          // ===================================
          // MODALS & COMMAND CENTER LOGIC
          // ===================================
          activeModal: null,
          modalData: {
            projectName: '', incidentTitle: '', incidentProb: 3, incidentImpact: 3,
            fundCategory: '', fundAmount: null, taskTitle: '', taskCritical: 'false', taskTeam: '',
            workerCerts: [], teamCompany: '', teamSpecialty: '', workerName: '', workerRole: ''
          },

          selectedProjectId: null,
          projectTab: 'planning',

          requestConfirm(message, callback) {
            this.confirmData = { isOpen: true, message, onConfirm: callback };
          },

          openProjectDetails(id) {
            this.selectedProjectId = id;
            this.currentView = 'project_detail';
            this.projectTab = 'planning';
          },

          getCurrentProject() {
            if (!this.selectedProjectId) return null;
            return this.projects.find(p => p.id === this.selectedProjectId);
          },

          computeProjectProgress(id) {
            const taskList = this.tasks[id];
            if (!taskList || taskList.length === 0) return 0;
            let total = 0;
            taskList.forEach(t => total += (typeof t.progress_percent === 'number' ? t.progress_percent : 0));
            return Math.floor(total / taskList.length);
          },

          computeTotalBudget(type) {
            if (!this.selectedProjectId || !this.budget[this.selectedProjectId]) return 0;
            let total = 0;
            this.budget[this.selectedProjectId].forEach(b => {
              total += type === 'previsionnel' ? parseFloat(b.amount_previsionnel || 0) : parseFloat(b.amount_reel || 0);
            });
            return total;
          },

          openModal(type, extraData = null) {
            this.activeModal = type;
            if ((type === 'editProject' || type === 'archiveProject') && extraData) {
              const p = this.projects.find(proj => proj.id === extraData);
              if (p) {
                this.modalData = {
                  targetId: p.id, projectName: p.name, projectStatus: p.status || 'a_faire',
                  projectClient: p.client || '', projectLocation: p.location || '',
                  projectStartDate: p.startDate || '', projectEndDate: p.endDate || '',
                  incidentTitle: '', incidentProb: 3, incidentImpact: 3, fundCategory: '', fundAmount: null, taskTitle: '', taskCritical: 'false', taskTeam: ''
                };
                return;
              }
            }
            if (type === 'editIncident' && extraData) {
              const inc = this.incidents.find(i => i.id === extraData);
              if (inc) {
                this.modalData = { targetId: inc.id, incidentStatus: inc.status, incidentSignature: '', projectName: '', projectStatus: 'a_faire', incidentTitle: inc.title || 'Dossier QSE', incidentProb: inc.prob || 3, incidentImpact: inc.impact || 3, incidentPhoto: inc.photo || '', incidentActions: inc.actions || '', fundCategory: '', fundAmount: null, taskTitle: '', taskCritical: 'false', taskTeam: '', aiFindings: null };
                return;
              }
            }
            if (type === 'annotateMedia' && extraData) {
              this.modalData = { targetId: extraData, annotationMode: 'draw' };
              setTimeout(() => {
                const item = this.mediaItems.find(m => m.id === extraData);
                if (item) this.initCanvas(item.data);
              }, 50);
              return;
            }
            if (type === 'editTimesheet' && extraData) {
              this.modalData = {
                targetId: extraData.workerId, teamId: extraData.teamId,
                timesheetDate: new Date().toISOString().split('T')[0], timesheetHours: 7.5
              };
              return;
            }
            this.modalData = {
              targetId: null, incidentStatus: 'ouvert', incidentSignature: '', projectName: '', projectStatus: 'a_faire',
              projectClient: '', projectLocation: '', projectStartDate: '', projectEndDate: '',
              incidentTitle: '', incidentDescription: '', incidentProb: 3, incidentImpact: 3, incidentPhoto: '',
              fundCategory: '', fundAmount: null, fundType: 'previsionnel', fundTargetLine: '', invoiceRef: '', invoiceStatus: 'pending', taskTitle: '', taskCritical: 'false', taskTeam: '',
              teamCompany: '', teamSpecialty: '', workerName: '', workerRole: '', workerCerts: [],
              annotationMode: 'draw', aiFindings: null
            };
          },

          closeModal() {
            this.activeModal = null;
            this.modalData = {};
          },

          getModalTitle() {
            const map = {
              'createProject': 'Initialiser un Nouveau Projet',
              'editProject': 'Modifier Projet (CRUD)',
              'archiveProject': 'Archiver le Projet (Soft Delete)',
              'reportIncident': 'Signaler un Incident QSE',
              'editIncident': 'Mettre à jour l\'Incident',
              'allocateFunds': 'Allouer des Fonds',
              'createTask': 'Planifier une Phase',
              'addWorker': 'Enregistrer du Personnel',
              'editTimesheet': 'Saisie des Heures (Timesheet)',
              'annotateMedia': 'Annotation Média',
              'register': 'Créer un Compte Dialg\'IA',
              'forgotPassword': 'Récupération d\'Accès',
              'editBudgetLine': 'Modifier la Ligne Budgétaire'
            };
            return map[this.activeModal] || '';
          },

          async submitCreateProject() {
            if (!this.modalData.projectName.trim()) return;
            try {
              const body = {
                name: this.modalData.projectName.trim(),
                client_name: this.modalData.projectClient,
                location: this.modalData.projectLocation,
                status: 'a_faire',
                start_date: this.modalData.projectStartDate || null,
                end_date: this.modalData.projectEndDate || null,
                budget_previsionnel: 0
              };
              const newProj = await this.apiCall('/api/projects', 'POST', body);
              this.projects.push({ ...newProj, progress: newProj.progress_percent });
              this.tasks[newProj.id] = [];
              this.budget[newProj.id] = [];
              this.teams[newProj.id] = [];

              this.logAction('CREATE_PROJ', 'Projet initialisé: ' + newProj.name);
              this.closeModal();
              this.openProjectDetails(newProj.id);
              this.showToast('Projet créé avec succès', 'success');
            } catch (e) {
              // error handled in apiCall
            }
          },

          async submitEditProject() {
            if (!this.modalData.projectName.trim() || !this.modalData.targetId) return;
            try {
              const body = {
                name: this.modalData.projectName.trim(),
                client_name: this.modalData.projectClient,
                location: this.modalData.projectLocation,
                status: this.modalData.projectStatus,
                start_date: this.modalData.projectStartDate || null,
                end_date: this.modalData.projectEndDate || null
              };

              const updatedProj = await this.apiCall(`/api/projects/${this.modalData.targetId}`, 'PUT', body);

              const pIndex = this.projects.findIndex(proj => proj.id === this.modalData.targetId);
              if (pIndex > -1) {
                this.projects[pIndex] = { ...this.projects[pIndex], ...updatedProj, progress: updatedProj.progress_percent };
                this.projects = [...this.projects];

                if (updatedProj.status === 'termine' && this.tasks[this.modalData.targetId]) {
                  this.tasks[this.modalData.targetId].forEach(t => { t.progress_percent = 100; t.status = 'resolu'; });
                }
                this.logAction('CRUD_UPDATE', 'Projet modifié: ' + updatedProj.name);
                this.showToast('Mise à jour réussie', 'success');
              }
              this.closeModal();
            } catch (e) {
              // error handled
            }
          },

          async submitArchiveProject() {
            if (!this.modalData.targetId) return;
            try {
              await this.apiCall(`/api/projects/${this.modalData.targetId}`, 'DELETE');

              const pIndex = this.projects.findIndex(proj => proj.id === this.modalData.targetId);
              if (pIndex > -1) {
                const name = this.projects[pIndex].name;
                this.projects.splice(pIndex, 1);
                this.projects = [...this.projects];
                delete this.tasks[this.modalData.targetId];
                delete this.budget[this.modalData.targetId];
                delete this.teams[this.modalData.targetId];

                this.logAction('CRUD_DELETE', 'Projet supprimé: ' + name);
                this.showToast('Projet supprimé', 'success');
                this.currentView = 'projects';
                this.selectedProjectId = null;
              }
              this.closeModal();
            } catch (e) {
              // error handled
            }
          },

          restoreProject(id) {
            // Deprecated / Handled differently if supporting soft delete on backend.
            this.showToast("La restauration n'est pas encore supportée via l'API.", "info");
          },

          destroyProjectHard(id) {
            this.requestConfirm('Cette action est irréversible. Toutes les données du projet seront supprimées. Continuer?', async () => {
              try {
                await this.apiCall(`/api/projects/${id}`, 'DELETE');
                const pIndex = this.projects.findIndex(proj => proj.id === id);
                if (pIndex > -1) {
                  const name = this.projects[pIndex].name;
                  this.projects.splice(pIndex, 1);
                  this.projects = [...this.projects];
                  delete this.tasks[id];
                  delete this.budget[id];
                  delete this.teams[id];
                  this.logAction('SYS_DESTROY', 'Destruction totale du dossier: ' + name);
                  this.showToast('Projet définitivement effacé', 'success');
                  if (this.selectedProjectId === id) {
                    this.currentView = 'projects';
                    this.selectedProjectId = null;
                  }
                }
              } catch (e) { }
            });
          },

          toggleDictation() {
            if (this.isDictating) {
              if (this.recognition) this.recognition.stop();
              this.isDictating = false;
              return;
            }

            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            if (!SpeechRecognition) {
              this.showToast("Dictée vocale non supportée sur ce navigateur", "error");
              return;
            }

            this.recognition = new SpeechRecognition();
            this.recognition.lang = 'fr-FR';
            this.recognition.continuous = false;
            this.recognition.interimResults = true;

            this.recognition.onstart = () => { this.isDictating = true; };
            this.recognition.onresult = (e) => {
              let finalTranscripts = '';
              for (let i = e.resultIndex; i < e.results.length; i++) {
                if (e.results[i].isFinal) finalTranscripts += e.results[i][0].transcript;
              }
              if (finalTranscripts) {
                this.modalData.incidentDescription = (this.modalData.incidentDescription ? this.modalData.incidentDescription + ' ' : '') + finalTranscripts;
              }
            };
            this.recognition.onerror = (e) => {
              if (e.error === 'not-allowed') {
                this.showToast("Permission microphone refusée.", "error");
              } else {
                this.showToast("Erreur de dictée vocale.", "error");
              }
              this.isDictating = false;
            };
            this.recognition.onend = () => { this.isDictating = false; };

            try {
              this.recognition.start();
            } catch (err) {
              this.isDictating = false;
              this.showToast("Impossible de démarrer la dictée vocale.", "error");
            }
          },

          async analyzeIncidentPhoto() {
            if (!this.modalData.incidentPhoto) {
              this.showToast("Veuillez d'abord fournir une URL ou une image.", "error");
              return;
            }
            try {
              const res = await this.apiCall('/api/ai/analyze-photo', 'POST', {
                image_data: this.modalData.incidentPhoto,
                project_id: this.selectedProjectId || null
              });
              this.modalData.aiFindings = res;
              this.showToast("Analyse IA terminée avec succès.", "success");
            } catch (err) {
              console.error(err);
              this.showToast("Erreur lors de l'analyse IA de l'image.", "error");
            }
          },

          async submitReportIncident() {
            if (!this.modalData.incidentTitle.trim()) return;
            const p = parseInt(this.modalData.incidentProb) || 3;
            const i = parseInt(this.modalData.incidentImpact) || 3;
            const score = p * i;
            let severity = 'faible';
            if (score >= 8) severity = 'moyen';
            if (score >= 15) severity = 'grave';
            if (score >= 20) severity = 'critique';

            try {
              const projId = this.selectedProjectId || (this.projects.length > 0 ? this.projects[0].id : null);
              if (!projId) {
                this.showToast("Veuillez sélectionner un projet d'abord.", "error");
                return;
              }

              const body = {
                project_id: projId,
                title: this.modalData.incidentTitle.trim(),
                description: this.modalData.incidentDescription ? this.modalData.incidentDescription + `\n(Risque estimé: ${score})` : `Risque estimé: ${score}`,
                severity: severity,
                type: 'securite', // default for now
                prob: p,
                impact: i
              };

              const newInc = await this.apiCall('/api/incidents', 'POST', body);
              this.incidents.unshift(newInc);
              this.logAction('QSE_ALERT', 'Incident signalé: ' + newInc.title);

              let s = 100;
              this.incidents.filter(inc => inc.status === 'ouvert').forEach(inc => {
                if (inc.severity === 'critique') s -= 20;
                if (inc.severity === 'grave') s -= 10;
                if (inc.severity === 'moyen') s -= 5;
              });
              this.safetyLevel = Math.max(0, s);

              this.showToast('Incident déclaré sur le réseau', 'success');
              this.closeModal();
            } catch (e) { }
          },

          async submitEditIncident() {
            if (!this.modalData.targetId) return;
            const idx = this.incidents.findIndex(i => i.id === this.modalData.targetId);
            if (idx > -1) {
              if (this.modalData.incidentStatus === 'cloture' && this.modalData.incidentSignature.trim().length < 3) {
                this.showToast("Signature électronique requise (nom complet) pour clôturer.", "error");
                return;
              }

              try {
                const body = {
                  status: this.modalData.incidentStatus,
                  photo: this.modalData.incidentPhoto || null,
                  actions: this.modalData.incidentActions || null
                };

                if (this.modalData.incidentStatus === 'cloture') {
                  body.resolution_signature = this.modalData.incidentSignature;
                  body.resolved_at = new Date().toISOString();
                }

                const updated = await this.apiCall(`/api/incidents/${this.modalData.targetId}`, 'PUT', body);
                this.incidents[idx] = updated;
                this.incidents = [...this.incidents]; // trigger reactivity

                if (updated.status === 'cloture') {
                  this.logAction('QSE_RESOLVED', `Incident clôturé par ${updated.resolution_signature}: ` + updated.title);
                } else {
                  this.logAction('QSE_UPDATE', 'Statut incident mis à jour: ' + updated.title);
                }
                this.showToast('Incident mis à jour', 'success');
              } catch (e) { }
            }
            this.closeModal();
          },

          async submitAllocateFunds() {
            if (!this.selectedProjectId || !this.modalData.fundAmount) return;
            try {
              if (this.modalData.fundType === 'previsionnel') {
                if (!this.modalData.fundCategory.trim()) return;

                const body = {
                  label: this.modalData.fundCategory.trim(),
                  category: 'general',
                  amount_previsionnel: parseFloat(this.modalData.fundAmount),
                  amount_initial: parseFloat(this.modalData.fundAmount),
                  amount_reel: 0
                };

                const newLine = await this.apiCall(`/api/projects/${this.selectedProjectId}/budget`, 'POST', body);

                if (!this.budget[this.selectedProjectId]) this.budget[this.selectedProjectId] = [];
                this.budget[this.selectedProjectId].push(newLine);
                this.logAction('FUNDS', 'Allocation budgétaire de ' + this.modalData.fundAmount + ' pour ' + this.modalData.fundCategory);
                this.showToast('Fonds alloués', 'success');
              } else if (this.modalData.fundType === 'avenant' || this.modalData.fundType === 'facture') {
                // Not supported natively in current backend schema for updates, assuming mock or future implementation
                this.showToast("Les avenants/factures ne sont pas encore gérés par l'API", "info");
              }
              this.budget = { ...this.budget }; // trigger reactivity
            } catch (e) { }
            this.closeModal();
          },

          async submitAddWorker() {
            if (!this.selectedProjectId || !this.modalData.workerName.trim()) return;
            try {
              if (!this.teams[this.selectedProjectId]) this.teams[this.selectedProjectId] = [];

              const company = this.modalData.teamCompany.trim() || 'Indépendant';
              const spec = this.modalData.teamSpecialty.trim() || 'Général';

              let team = this.teams[this.selectedProjectId].find(t => t.company_name.toLowerCase() === company.toLowerCase());

              if (!team) {
                // Create team via API
                const teamBody = { company_name: company, specialty: spec };
                team = await this.apiCall(`/api/projects/${this.selectedProjectId}/teams`, 'POST', teamBody);
                team.members = [];
                this.teams[this.selectedProjectId].push(team);
              }

              // Create member via API
              const memberBody = {
                name: this.modalData.workerName.trim(),
                role: this.modalData.workerRole.trim() || 'Ouvrier',
                phone: null
                // Note: 'certs' or 'timesheets' are not fully supported by standard backend models shown earlier. We keep it light.
              };

              const newMember = await this.apiCall(`/api/teams/${team.id}/members`, 'POST', memberBody);

              // Backend might not return full nested structure with timesheets locally array yet
              newMember.certs = [];
              newMember.timesheets = [];
              team.members.push(newMember);

              this.logAction('HR_ADDED', `Personnel ajouté: ${newMember.name} chez ${company}`);
              this.teams = { ...this.teams };
              this.showToast('Membre ajouté avec succès', 'success');
            } catch (e) { }
            this.closeModal();
          },

          async submitTimesheet() {
            if (!this.selectedProjectId || !this.modalData.targetId || !this.modalData.teamId) return;
            const teamIdx = this.teams[this.selectedProjectId].findIndex(t => t.id === this.modalData.teamId);
            if (teamIdx > -1) {
              const workerIdx = this.teams[this.selectedProjectId][teamIdx].members.findIndex(m => m.id === this.modalData.targetId);
              if (workerIdx > -1) {
                try {
                  // Mock API Call - Replace with real endpoint when ready
                  // await this.apiCall(`/api/teams/${this.modalData.teamId}/members/${this.modalData.targetId}/timesheets`, 'POST', { date: this.modalData.timesheetDate, hours: parseFloat(this.modalData.timesheetHours) });

                  if (!this.teams[this.selectedProjectId][teamIdx].members[workerIdx].timesheets) {
                    this.teams[this.selectedProjectId][teamIdx].members[workerIdx].timesheets = [];
                  }
                  this.teams[this.selectedProjectId][teamIdx].members[workerIdx].timesheets.push({
                    id: 'TS-' + Math.floor(Math.random() * 10000),
                    date: this.modalData.timesheetDate, hours: parseFloat(this.modalData.timesheetHours)
                  });
                  this.logAction('HR_TIMESHEET', `${this.modalData.timesheetHours}h pointées pour ${this.teams[this.selectedProjectId][teamIdx].members[workerIdx].name} le ${this.modalData.timesheetDate}`);
                  this.teams = { ...this.teams };
                  this.showToast('Pointage enregistré', 'success');
                } catch (e) { }
              }
            }
            this.closeModal();
          },

          getProjectTimelineStats(projectId) {
            const pts = this.tasks[projectId] || [];
            if (pts.length === 0) return null;
            const minD = Math.min(...pts.map(t => new Date(t.start_date).getTime()));
            const maxD = Math.max(...pts.map(t => new Date(t.end_date).getTime()));
            const dayMs = 1000 * 60 * 60 * 24;
            let totalDays = (maxD - minD) / dayMs;
            if (totalDays <= 0) totalDays = 1;
            return { minD, maxD, totalDays, dayMs };
          },

          getTaskGridStyle(task, stats) {
            if (!task.start_date || !task.end_date || !stats) return 'grid-column: 1 / 31;';
            const start = new Date(task.start_date).getTime();
            const end = new Date(task.end_date).getTime();
            const colsPerDay = 30 / stats.totalDays;

            let startCol = Math.max(1, Math.floor(((start - stats.minD) / stats.dayMs) * colsPerDay) + 1);
            let endCol = Math.max(startCol + 1, Math.ceil(((end - stats.minD) / stats.dayMs) * colsPerDay) + 1);

            if (startCol > 30) startCol = 30;
            if (endCol > 31) endCol = 31;

            return 'grid-column: ' + startCol + ' / ' + endCol + ';';
          },

          getTaskStyle(task, stats) {
            if (!task.start_date || !task.end_date || !stats) return 'left: 0%; width: 100%;';
            const start = new Date(task.start_date).getTime();
            const end = new Date(task.end_date).getTime();
            let leftPercent = ((start - stats.minD) / (stats.totalDays * stats.dayMs)) * 100;
            let widthPercent = ((end - start) / (stats.totalDays * stats.dayMs)) * 100;
            if (leftPercent < 0) leftPercent = 0;
            if (widthPercent <= 0) widthPercent = 2; // minimum visual width
            return `left: ${leftPercent}%; width: ${widthPercent}%;`;
          },

          deleteTeam(teamId) {
            if (!this.selectedProjectId || !this.teams[this.selectedProjectId]) return;
            this.requestConfirm('Retirer cette entreprise et tous ses employés du chantier ?', () => {
              this.teams[this.selectedProjectId] = this.teams[this.selectedProjectId].filter(t => t.id !== teamId);
              this.teams = { ...this.teams };
              this.logAction('HR_REMOVED', `Entreprise retirée du projet.`);
            });
          },

          deleteWorker(teamId, workerId) {
            if (!this.selectedProjectId || !this.teams[this.selectedProjectId]) return;
            const tIdx = this.teams[this.selectedProjectId].findIndex(t => t.id === teamId);
            if (tIdx > -1) {
              this.teams[this.selectedProjectId][tIdx].members = this.teams[this.selectedProjectId][tIdx].members.filter(m => m.id !== workerId);
              this.teams = { ...this.teams };
              this.logAction('HR_REMOVED', `Menuisier/Ouvrier retiré du registre.`);
            }
          },

          async submitCreateTask() {
            if (!this.selectedProjectId || !this.modalData.taskTitle.trim()) return;
            try {
              if (!this.tasks[this.selectedProjectId]) this.tasks[this.selectedProjectId] = [];

              const startStr = new Date().toISOString().substring(0, 10);
              const body = {
                title: this.modalData.taskTitle.trim(),
                is_critical: this.modalData.taskCritical === 'true',
                assigned_team: this.modalData.taskTeam.trim() || 'Non assigné',
                status: 'a_faire',
                progress_percent: 0,
                start_date: startStr,
                end_date: null
              };

              const newTask = await this.apiCall(`/api/projects/${this.selectedProjectId}/tasks`, 'POST', body);
              this.tasks[this.selectedProjectId].push(newTask);

              this.logAction('PHASE_PLAN', 'Nouvelle phase: ' + newTask.title);
              this.showToast('Tâche créée', 'success');
            } catch (e) { }
            this.closeModal();
          },

          handlePhotoUpload(e) {
            const files = e.target.files;
            if (!files || files.length === 0) return;

            Array.from(files).forEach(file => {
              new Compressor(file, {
                quality: 0.6,
                maxWidth: 1200,
                success: (compressedResult) => {
                  const reader = new FileReader();
                  reader.onload = (evt) => {
                    this.mediaItems.push({
                      id: 'IMG-' + Date.now() + Math.random().toString(36).substr(2, 5),
                      name: file.name,
                      data: evt.target.result
                    });
                    this.logAction('MEDIA_UPLOAD', 'Média optimisé et importé: ' + file.name);
                    this.mediaItems = [...this.mediaItems];
                    setTimeout(() => lucide.createIcons(), 50);
                  };
                  reader.readAsDataURL(compressedResult);
                },
                error: (err) => {
                  this.logAction('MEDIA_ERROR', 'Erreur compression: ' + err.message);
                }
              });
            });
            e.target.value = '';
          },

          deleteMedia(id) {
            this.mediaItems = this.mediaItems.filter(m => m.id !== id);
            this.logAction('MEDIA_DELETE', 'Média supprimé de la galerie.');
          },

          initCanvas(base64Data) {
            const canvas = document.getElementById('annotationCanvas');
            if (!canvas) return;
            this.ctx = canvas.getContext('2d');
            const img = new Image();
            img.onload = () => {
              // Fixed geometry for precise drawing
              const maxWidth = canvas.parentElement.clientWidth;
              const maxHeight = canvas.parentElement.clientHeight;
              const ratio = Math.min(maxWidth / img.width, maxHeight / img.height);
              canvas.width = img.width * ratio;
              canvas.height = img.height * ratio;

              this.ctx.clearRect(0, 0, canvas.width, canvas.height);
              this.ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            };
            img.src = base64Data;

            const getPos = (e) => {
              const rect = canvas.getBoundingClientRect();
              if (e.touches) {
                return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
              }
              return { x: e.clientX - rect.left, y: e.clientY - rect.top };
            };

            const startDraw = (e) => {
              const pos = getPos(e);

              if (this.modalData.annotationMode === 'pin') {
                // Placer un pin rouge
                this.ctx.fillStyle = '#ef4444';
                this.ctx.shadowColor = 'rgba(255, 0, 0, 0.5)';
                this.ctx.shadowBlur = 10;
                this.ctx.beginPath();
                this.ctx.arc(pos.x, pos.y, 8, 0, Math.PI * 2);
                this.ctx.fill();
                this.ctx.lineWidth = 2;
                this.ctx.strokeStyle = '#ffffff';
                this.ctx.stroke();
                this.ctx.shadowBlur = 0; // reset

                // Sauvegarder l'image modifiée
                const newBase64 = canvas.toDataURL("image/jpeg", 0.9);
                const idx = this.mediaItems.findIndex(m => m.id === this.modalData.targetId);
                if (idx > -1) {
                  this.mediaItems[idx].data = newBase64;
                  this.mediaItems = [...this.mediaItems];
                }

                const mediaName = idx > -1 ? this.mediaItems[idx].name : 'Plan Local';
                this.openModal('reportIncident', this.selectedProjectId);
                this.modalData.incidentPhoto = newBase64;
                this.logAction('QSE_PIN', "Marqueur d'incident placé sur le plan " + mediaName + ".");
                return;
              }

              this.isDrawing = true;
              this.ctx.beginPath();
              this.ctx.moveTo(pos.x, pos.y);
            };

            const draw = (e) => {
              if (!this.isDrawing || this.modalData.annotationMode === 'pin') return;
              e.preventDefault();
              this.ctx.strokeStyle = '#ef4444';
              this.ctx.lineWidth = 3;
              this.ctx.lineCap = 'round';
              const pos = getPos(e);
              this.ctx.lineTo(pos.x, pos.y);
              this.ctx.stroke();
            };

            const stopDraw = () => { this.isDrawing = false; };

            canvas.onmousedown = startDraw;
            canvas.onmousemove = draw;
            canvas.onmouseup = stopDraw;
            canvas.onmouseleave = stopDraw;

            canvas.ontouchstart = startDraw;
            canvas.ontouchmove = draw;
            canvas.ontouchend = stopDraw;
            canvas.ontouchcancel = stopDraw;
          },

          clearCanvas() {
            const item = this.mediaItems.find(m => m.id === this.modalData.targetId);
            if (item) this.initCanvas(item.data);
          },

          saveAnnotation() {
            const canvas = document.getElementById('annotationCanvas');
            const newBase64 = canvas.toDataURL("image/jpeg", 0.9);
            const idx = this.mediaItems.findIndex(m => m.id === this.modalData.targetId);
            if (idx > -1) {
              this.mediaItems[idx].data = newBase64;
              this.mediaItems = [...this.mediaItems];
              this.logAction('MEDIA_ANNOT', 'Annotation sauvegardée sur zone sécurisée.');
            }
            this.closeModal();
          },

          getSearchResults() {
            const q = this.searchQuery.toLowerCase().trim();
            if (!q) return [];
            let results = [];

            // Search Projects
            this.projects.filter(p => !p.archived).forEach(p => {
              if (p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || (p.client && p.client.toLowerCase().includes(q)) || (p.location && p.location.toLowerCase().includes(q))) {
                results.push({
                  type: 'PROJET', id: p.id, title: p.name, subtitle: `Dossier: ${p.id} - Statut: ${p.status}`
                });
              }
            });

            // Search Incidents
            this.incidents.forEach(inc => {
              if (inc.title.toLowerCase().includes(q) || (inc.description && inc.description.toLowerCase().includes(q))) {
                results.push({
                  type: 'INCIDENT', id: inc.id, targetProject: inc.project_id, title: inc.title, subtitle: `Criticité: ${inc.severity} - ${inc.occurred_at ? inc.occurred_at.substring(0, 10) : ''}`
                });
              }
            });

            // Search Teams & Workers
            Object.keys(this.teams).forEach(projId => {
              this.teams[projId].forEach(t => {
                let match = false;
                if (t.company_name.toLowerCase().includes(q) || t.specialty.toLowerCase().includes(q)) match = true;
                t.members.forEach(m => {
                  if (m.name.toLowerCase().includes(q) || m.role.toLowerCase().includes(q)) match = true;
                });
                if (match) {
                  results.push({
                    type: 'EQUIPE', id: t.id, targetProject: projId, title: t.company_name, subtitle: `Spécialité: ${t.specialty} (${t.members.length} personnels associés)`
                  });
                }
              });
            });

            // Search Tasks/Phases
            Object.keys(this.tasks).forEach(projId => {
              this.tasks[projId].forEach(task => {
                if (task.title.toLowerCase().includes(q) || task.id.toLowerCase().includes(q) || (task.assigned_team && task.assigned_team.toLowerCase().includes(q))) {
                  results.push({
                    type: 'PROJET', id: projId, title: task.title, subtitle: `Phase rattachée au projet ${projId}`
                  });
                }
              });
            });

            // Search Budget
            Object.keys(this.budget).forEach(projId => {
              this.budget[projId].forEach(b => {
                if (b.label.toLowerCase().includes(q) || b.id.toLowerCase().includes(q)) {
                  results.push({
                    type: 'PROJET', id: projId, title: b.label, subtitle: `Ligne budgétaire - Projet ${projId}`
                  });
                }
              })
            });

            return results.slice(0, 15);
          },



          getUpcomingDeadlines() {
            let allTasks = [];
            Object.keys(this.tasks).forEach(pid => {
              const p = this.projects.find(p => p.id === pid && !p.archived);
              if (p) {
                this.tasks[pid].forEach(t => {
                  if (t.status !== 'termine' && t.end_date !== '') {
                    allTasks.push({ ...t, project_id: pid, project_name: p.name });
                  }
                })
              }
            });
            // Sort by date nearest
            return allTasks.sort((a, b) => new Date(a.end_date) - new Date(b.end_date)).slice(0, 5);
          },

          isLate(dateString) {
            if (!dateString || dateString === '') return false;
            return new Date(dateString) < new Date();
          },

          executeSearchNav(res) {
            this.searchOpen = false;
            this.searchQuery = '';
            if (res.type === 'PROJET') {
              this.openProjectDetails(res.id);
            } else if (res.type === 'INCIDENT') {
              if (res.targetProject === 'GLOBAL') {
                this.currentView = 'incidents';
              } else {
                this.openProjectDetails(res.targetProject);
                this.projectTab = 'safety';
              }
            } else if (res.type === 'EQUIPE') {
              this.openProjectDetails(res.targetProject);
              this.projectTab = 'team';
            }
          },
          showToast(message, type = 'success') {
            const id = Date.now() + Math.random();
            this.toasts.push({ id, message, type });
            setTimeout(() => {
              this.toasts = this.toasts.filter(t => t.id !== id);
            }, type === 'error' ? 5000 : 3500);
          },

          logAction(type, desc) {
            const now = new Date();
            const logId = 'LOG-' + Math.floor(Math.random() * 100000);
            this.audit.unshift({ id: logId, type, desc, time: now.toISOString(), timeStr: now.toLocaleTimeString().substring(0, 5) });
            if (this.audit.length > 100) this.audit.pop();
            this.showToast(desc, type.includes('DELETE') || type.includes('ERROR') || type.includes('ALERT') ? 'error' : 'success');

            // Notification routing
            if (type.includes('ALERT') || type.includes('RESOLVED') || type.includes('LATE')) {
              this.notifications.unshift({ id: logId, title: type.includes('ALERT') ? 'Alerte Système' : 'Mise é jour', message: desc, read: false, time: now.toISOString() });
            }
          },


          runAudit() {
            this.showToast('Moteur IA activé. Analyse multifactorielle en cours...', 'info');
            setTimeout(() => {
              this.showToast('Audit terminé et recommandations générées.', 'success');
              this.projectTab = 'audit';
            }, 800);
          },

          generateAudit(pid) {
            let healthScore = 100;
            let factors = [];
            let recommendations = [];

            if (!pid) return { healthScore: 0, factors: [], recommendations: [] };

            const p = this.projects.find(x => x.id === pid);
            const pTsks = this.tasks[pid] || [];
            const pBudget = this.budget[pid] || [];
            const pIncs = this.incidents.filter(i => (i.project_id === pid || i.project_id === 'GLOBAL') && i.status !== 'cloture');
            const pTeams = this.teams[pid] || [];

            // 1. Budget vs Progress
            let totalPrev = 0; let totalReel = 0;
            pBudget.forEach(b => { totalPrev += parseFloat(b.amount_previsionnel); totalReel += parseFloat(b.amount_reel); });

            let progress = p ? parseInt(p.progress) : 0;
            if (totalPrev > 0 && totalReel > 0) {
              const spendRatio = (totalReel / totalPrev) * 100;
              if (spendRatio > progress + 15) {
                healthScore -= 30;
                factors.push({
                  type: 'danger', msg: 'Dépassement critique : Consommé (' + spendRatio.toFixed(0) + '%) dépasse largement l\'avancement (' + progress + '%).'
                });
                recommendations.push({ title: 'Alerte Déficit Financier', detail: 'Bloquez les nouveaux achats non critiques et déclenchez un audit des heures pointées par les équipes sous-traitantes.' });
              } else if (spendRatio > progress + 5) {
                healthScore -= 10;
                factors.push({
                  type: 'warn', msg: 'Dérive budgétaire légère : Consommé (' + spendRatio.toFixed(0) + '%) vs Avancement (' + progress + '%).'
                });
                recommendations.push({ title: 'Vigilance Budgétaire', detail: 'Vérifiez les commandes fournisseurs en attente et re-négociez les futurs avenants.' });
              }
            }

            // 2. Planning delays & Workforce
            let delayedTasks = 0;
            const now = new Date();
            pTsks.forEach(t => {
              if (t.status !== 'resolu' && t.end_date !== '' && new Date(t.end_date) < now) delayedTasks++;
            });

            if (delayedTasks > 0) {
              healthScore -= (delayedTasks * 10);
              factors.push({
                type: 'danger', msg: delayedTasks + ' phase(s) en retard sur le planning cible.'
              });

              let totalWorkers = 0;
              pTeams.forEach(t => totalWorkers += (t.members ? t.members.length : 0));

              if (totalWorkers < 5) {
                recommendations.push({
                  title: 'Action requise : Sous-effectif', detail: 'Le retard est probablement dû à un manque de main d\'oeuvre (' + totalWorkers + ' compagnons sur site). Renforcez les équipes critiques rapidement.'
                });
              } else {
                recommendations.push({
                  title: "Action requise : Goulot d'étranglement", detail: 'La main d\'oeuvre est présente (' + totalWorkers + ' compagnons) mais la phase patine. Auditez la chaîne d\'approvisionnement matériel.'
                });
              }
            }

            // 3. QSE Constraints
            const criticalIncs = pIncs.filter(i => i.severity === 'critique' || i.severity === 'grave');
            if (criticalIncs.length > 0) {
              healthScore -= (criticalIncs.length * 15);
              factors.push({
                type: 'danger', msg: criticalIncs.length + ' incident(s) Grave/Critique ouvert(s). Impact sécurité immédiat.'
              });
              recommendations.push({ title: 'Arrêt de Production (Stand-Down)', detail: 'Alerte Rouge : Organisez un quart d\'heure sécurité et résolvez les incidents prioritaires avant toute continuation de production sur le chantier.' });
            }

            if (healthScore < 0) healthScore = 0;

            return { healthScore, factors, recommendations };
          },
          exportData() {

            const data = {
              v: '2.0-b2b', meta: { exportedAt: new Date().toISOString(), by: this.currentUser },
              state: { projects: this.projects, incidents: this.incidents, tasks: this.tasks, budget: this.budget, teams: this.teams, audit: this.audit }
            };
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url;
            a.download = `cgc_b2b_backup_${new Date().getTime()}.json`;
            a.click(); URL.revokeObjectURL(url);
            this.logAction('SYS_BACKUP', 'Exported System B2B State.');
          },


          openSyncModal() {
            this.openModal('sync');
            this.logAction('SYS_P2P', 'Ouverture du scanner Ghost Sync P2P.');
            setTimeout(() => { this.generateQR(); }, 150);
          },
          generateQR() {
            const qrBox = document.getElementById('qrcode-container');
            if (!qrBox) return;
            qrBox.innerHTML = '';
            try {
              // We compress to a hash visually for the local simulation
              const payload = 'cgcsync://' + btoa(JSON.stringify({ v: 2, id: this.selectedProjectId || 'ALL', ts: Date.now() })).substring(0, 60);
              new QRCode(qrBox, {
                text: payload,
                width: 150,
                height: 150,
                colorDark: "#000000",
                colorLight: "#ffffff",
                correctLevel: QRCode.CorrectLevel.L
              });
            } catch (err) {
              console.warn(err);
            }
          },
          simulateScan() {
            this.showToast('Synchronisation P2P en cours...', 'info');
            setTimeout(() => {
              this.showToast('Ghost Sync réussie. Données mergées avec le pair.', 'success');
              this.logAction('SYS_P2P_MERGE', 'State merged via Ghost Sync Protocol.');
              this.closeModal();
            }, 1500);
          },

          // ─────────────────────────────────────────────────────────
          // FEATURE 5: Advanced Project Filters
          // ─────────────────────────────────────────────────────────
          filterClient: '',
          filterStatus: '',
          filterStartMonth: '',

          getFilteredProjects() {
            return this.projects.filter(p => {
              if (p.archived) return false;
              if (this.filterStatus && p.status !== this.filterStatus) return false;
              if (this.filterClient) {
                const q = this.filterClient.toLowerCase();
                if (!p.name.toLowerCase().includes(q) && !(p.client || '').toLowerCase().includes(q)) return false;
              }
              if (this.filterStartMonth && p.startDate) {
                if (!p.startDate.startsWith(this.filterStartMonth)) return false;
              }
              return true;
            });
          },

          // ─────────────────────────────────────────────────────────
          // FEATURE 4: Calendar View
          // ─────────────────────────────────────────────────────────
          calendarYear: new Date().getFullYear(),
          calendarMonth: new Date().getMonth(),
          calendarCells: [],
          get calendarMonthLabel() {
            return new Date(this.calendarYear, this.calendarMonth).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
          },

          buildCalendar() {
            const year = this.calendarYear, month = this.calendarMonth;
            const firstDay = new Date(year, month, 1);
            const lastDay = new Date(year, month + 1, 0);
            const today = new Date().toISOString().substring(0, 10);

            // Get all tasks across projects
            const allTasks = [];
            Object.entries(this.tasks).forEach(([projectId, taskList]) => {
              const project = this.projects.find(p => p.id === projectId);
              if (!project || project.archived) return;
              const colorHash = projectId.split('').reduce((h, c) => (h << 5) - h + c.charCodeAt(0), 0);
              const hue = Math.abs(colorHash) % 360;
              const color = 'hsl(' + hue + ', 70%, 60%)';
              (taskList || []).forEach(t => {
                if (t.start_date && t.start_date !== '') {
                  allTasks.push({ ...t, project_id: projectId, project_name: project.name, color });
                }
              });
            });

            // Build grid starting from Monday
            let startDOW = firstDay.getDay(); // 0=Sun
            startDOW = startDOW === 0 ? 6 : startDOW - 1; // Mon=0
            const cells = [];
            const startDate = new Date(firstDay);
            startDate.setDate(startDate.getDate() - startDOW);

            for (let i = 0; i < 42; i++) {
              const d = new Date(startDate);
              d.setDate(startDate.getDate() + i);
              const dateStr = d.toISOString().substring(0, 10);
              const isCurrentMonth = d.getMonth() === month;
              const isToday = dateStr === today;
              const tasks = allTasks.filter(t => {
                if (t.start_date <= dateStr && (t.end_date === '' || t.end_date >= dateStr)) return true;
                return t.start_date === dateStr;
              }).slice(0, 3);
              cells.push({ day: d.getDate(), dateStr, isCurrentMonth, isToday, tasks });
            }
            this.calendarCells = cells;
          },

          prevCalendarMonth() {
            if (this.calendarMonth === 0) { this.calendarMonth = 11; this.calendarYear--; }
            else this.calendarMonth--;
            this.buildCalendar();
          },

          nextCalendarMonth() {
            if (this.calendarMonth === 11) { this.calendarMonth = 0; this.calendarYear++; }
            else this.calendarMonth++;
            this.buildCalendar();
          },

          // ─────────────────────────────────────────────────────────
          // FEATURE 3: Real-time Notification Engine
          // ─────────────────────────────────────────────────────────
          _notifiedIds: [],

          startNotificationEngine() {
            const check = () => {
              if (!this.currentUser) return;
              const today = new Date();
              const todayStr = today.toISOString().substring(0, 10);

              // Check task deadlines
              Object.entries(this.tasks).forEach(([projectId, taskList]) => {
                const project = this.projects.find(p => p.id === projectId);
                if (!project || project.archived) return;
                (taskList || []).forEach(t => {
                  if (!t.end_date || t.end_date === '' || t.status === 'resolu') return;
                  const daysLeft = Math.ceil((new Date(t.end_date) - today) / 86400000);
                  const nid = 'task_' + t.id + '_deadline';
                  if (daysLeft <= 7 && daysLeft >= 0 && !this._notifiedIds.includes(nid)) {
                    this._notifiedIds.push(nid);
                    const urgency = daysLeft <= 2 ? 'error' : 'warning';
                    this.showToast('⚠️ Échéance J-' + daysLeft + ' : « ' + t.title + ' » — ' + project.name, urgency === 'error' ? 'error' : 'info');
                  }
                  if (daysLeft < 0 && !this._notifiedIds.includes('overdue_' + t.id)) {
                    this._notifiedIds.push('overdue_' + t.id);
                    this.showToast('🔴 Phase EN RETARD : « ' + t.title + ' » — ' + project.name, 'error');
                  }
                });
              });

              // Check open critical incidents > 48h
              this.incidents.filter(i => i.status === 'ouvert').forEach(inc => {
                const nid = 'inc_old_' + inc.id;
                if (this._notifiedIds.includes(nid)) return;
                const ageHours = (today - new Date(inc.occurred_at)) / 3600000;
                if (ageHours > 48) {
                  this._notifiedIds.push(nid);
                  this.showToast('🛡️ Incident non traité depuis ' + Math.floor(ageHours / 24) + 'j : « ' + inc.title + ' »', 'error');
                }
              });
            };
            setTimeout(check, 3000); // First check at startup
            setInterval(check, 60000);
          },

          // ─────────────────────────────────────────────────────────
          // FEATURE 2: Enhanced AI Audit engine (Connected to Backend)
          // ─────────────────────────────────────────────────────────
          async runEnhancedAudit(projectId) {
            try {
              // Call the real python backend
              const res = await this.apiCall('/api/ai/predict', 'POST', { project_id: projectId });

              // Map Python API response to existing UI structure
              const recs = res.critical_factors.map(f => ({
                cat: '⚠️ Risque IA', level: 'error', title: 'Facteur de risque identifié', msg: f
              })).concat(
                res.recommendations.map(r => ({
                  cat: '💡 Recommandation IA', level: 'success', title: 'Action suggérée', msg: r
                }))
              );

              let score = res.confidence;
              if (res.risk_level === 'Élevé') score = Math.min(score, 45);
              else if (res.risk_level === 'Moyen') score = 65;

              this.auditResult = { score, recommendations: recs };
              return this.auditResult;
            } catch (error) {
              console.error("Erreur lors de l'audit IA:", error);
              this.auditResult = {
                score: 50,
                recommendations: [{ cat: 'Système', level: 'warn', title: 'Erreur IA', msg: 'Impossible de contacter le moteur IA.' }]
              };
              return this.auditResult;
            }
          },

          // ─────────────────────────────────────────────────────────
          // FEATURE 1: Gantt SVG dependency arrows
          // ─────────────────────────────────────────────────────────
          drawGanttArrows() {
            this.$nextTick(() => {
              const svg = document.getElementById('gantt-arrows-svg');
              if (!svg) return;
              svg.innerHTML = '';
              const tasks = this.tasks[this.selectedProjectId] || [];
              tasks.forEach(task => {
                if (!task.dependency_id) return;
                const fromEl = document.getElementById('gantt-bar-' + task.dependency_id);
                const toEl = document.getElementById('gantt-bar-' + task.id);
                if (!fromEl || !toEl) return;
                const svgRect = svg.getBoundingClientRect();
                const fromRect = fromEl.getBoundingClientRect();
                const toRect = toEl.getBoundingClientRect();
                const x1 = fromRect.right - svgRect.left;
                const y1 = fromRect.top + fromRect.height / 2 - svgRect.top;
                const x2 = toRect.left - svgRect.left;
                const y2 = toRect.top + toRect.height / 2 - svgRect.top;
                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                const mx = (x1 + x2) / 2;
                path.setAttribute('d', 'M ' + x1 + ' ' + y1 + ' C ' + mx + ' ' + y1 + ', ' + mx + ' ' + y2 + ', ' + x2 + ' ' + y2);
                path.setAttribute('stroke', '#eab308');
                path.setAttribute('stroke-width', '1.5');
                path.setAttribute('fill', 'none');
                path.setAttribute('stroke-dasharray', '4 3');
                path.setAttribute('opacity', '0.7');
                // Arrowhead
                const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
                arrow.setAttribute('points', x2 + ',' + y2 + ' ' + (x2 - 6) + ',' + (y2 - 4) + ' ' + (x2 - 6) + ',' + (y2 + 4));
                arrow.setAttribute('fill', '#eab308');
                arrow.setAttribute('opacity', '0.7');
                svg.appendChild(path);
                svg.appendChild(arrow);
              });
            });
          },

          importData(e) {

            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (evt) => {
              try {
                const data = JSON.parse(evt.target.result);
                if (data && data.state) {
                  this.projects = data.state.projects || [];
                  this.incidents = data.state.incidents || [];
                  this.tasks = data.state.tasks || {};
                  this.budget = data.state.budget || {};
                  this.teams = data.state.teams || {};
                  this.audit = data.state.audit || [];
                  this.logAction('SYS_RESTORE', 'Restored System State from JSON.');
                  this.currentView = 'dashboard';
                }
              } catch (err) {
                this.showToast('Erreur lors de la lecture du fichier JSON', 'error');
              }
            };
            reader.readAsText(file);
            e.target.value = '';
          }
        }
      };
    });
    });
  