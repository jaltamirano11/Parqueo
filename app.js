// Espera a que el DOM esté completamente cargado antes de ejecutar el script
document.addEventListener('DOMContentLoaded', () => {

    // Clase para manejar las operaciones con IndexedDB
    class IndexedDBManager {
        constructor(dbName, dbVersion) {
            this.dbName = dbName;
            this.dbVersion = dbVersion;
            this.db = null;
        }

        open() {
            return new Promise((resolve, reject) => {
                const request = indexedDB.open(this.dbName, this.dbVersion);

                request.onerror = (event) => reject("Error al abrir IndexedDB.");

                request.onsuccess = (event) => {
                    this.db = event.target.result;
                    resolve();
                };

                request.onupgradeneeded = (event) => {
                    this.db = event.target.result;
                    if (!this.db.objectStoreNames.contains('usuarios')) {
                        this.db.createObjectStore('usuarios', { keyPath: 'id' });
                    }
                    if (!this.db.objectStoreNames.contains('parqueo')) {
                        this.db.createObjectStore('parqueo', { keyPath: 'espacioId' });
                    }
                };
            });
        }

        add(storeName, data) {
            return new Promise((resolve, reject) => {
                const transaction = this.db.transaction([storeName], 'readwrite');
                const store = transaction.objectStore(storeName);
                const request = store.add(data);
                request.onsuccess = () => resolve();
                request.onerror = (event) => reject(`Error al añadir en ${storeName}: ${event.target.error}`);
            });
        }
        
        get(storeName, key) {
            return new Promise((resolve, reject) => {
                const transaction = this.db.transaction([storeName], 'readonly');
                const store = transaction.objectStore(storeName);
                const request = store.get(key);
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(`Error al obtener de ${storeName}`);
            });
        }

        getAll(storeName) {
            return new Promise((resolve, reject) => {
                const transaction = this.db.transaction([storeName], 'readonly');
                const store = transaction.objectStore(storeName);
                const request = store.getAll();
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(`Error al obtener todo de ${storeName}`);
            });
        }

        delete(storeName, key) {
            return new Promise((resolve, reject) => {
                const transaction = this.db.transaction([storeName], 'readwrite');
                const store = transaction.objectStore(storeName);
                const request = store.delete(key);
                request.onsuccess = () => resolve();
                request.onerror = () => reject(`Error al eliminar de ${storeName}`);
            });
        }
    }

    // Clase principal que maneja la lógica de la aplicación
    class SistemaParqueo {
        constructor() {
            this.dbManager = new IndexedDBManager('ParqueoDB', 1);
            this.currentUser = null;
            this.espacios = this.generarNomenclaturaEspacios();
            this.currentEspacioId = null; // Para saber qué espacio se está gestionando
            this.init();
        }
        
        async init() {
            await this.dbManager.open();
            this.initEventListeners();
            this.renderizarParqueo();
        }
        
        // Configura todos los event listeners de la aplicación
        initEventListeners() {
            // Formularios
            document.getElementById('login-form').addEventListener('submit', this.handleLogin.bind(this));
            document.getElementById('register-form').addEventListener('submit', this.handleRegister.bind(this));
            document.getElementById('ocupar-espacio-form').addEventListener('submit', this.handleOcuparEspacio.bind(this));

            // Modales
            document.getElementById('show-register-link').addEventListener('click', () => this.abrirModal('register-modal'));
            document.querySelectorAll('.close-btn').forEach(btn => {
                btn.addEventListener('click', (e) => this.cerrarModal(e.target.dataset.modal));
            });
            document.getElementById('custom-alert-ok').addEventListener('click', () => this.cerrarModal('custom-alert-modal'));
            
            // Validaciones en tiempo real para el formulario de registro
            this.initRegisterFormValidation();
        }

        // --- Lógica de Autenticación y Usuarios ---

        async handleLogin(e) {
            e.preventDefault();
            const usuario = document.getElementById('login-usuario').value.toUpperCase();
            const pass = document.getElementById('login-password').value;
            
            if (!/^[A-Z]+$/.test(usuario)) {
                this.mostrarAlerta("Error de Formato", "El usuario debe contener solo letras mayúsculas (A-Z).");
                return;
            }

            try {
                const usuarios = await this.dbManager.getAll('usuarios');
                const userFound = usuarios.find(u => u.usuario === usuario);

                if (userFound && userFound.password === pass) {
                    this.currentUser = userFound;
                    document.getElementById('auth-container').classList.remove('active');
                    document.getElementById('main-app').classList.add('active');
                    document.getElementById('logged-user-name').textContent = this.currentUser.nombre;
                    this.actualizarHeader();
                } else {
                     this.mostrarAlerta("Error de Autenticación", "Usuario o contraseña incorrectos. Si no tiene cuenta, puede crear una nueva.");
                }
            } catch (error) {
                this.mostrarAlerta("Error de Base de Datos", "No se pudo verificar el usuario.");
            }
        }

        async handleRegister(e) {
            e.preventDefault();
            const nombre = document.getElementById('reg-nombre').value;
            const apellido1 = document.getElementById('reg-apellido1').value;
            const apellido2 = document.getElementById('reg-apellido2').value;
            const id = document.getElementById('reg-id').value;
            const telefono = document.getElementById('reg-telefono').value;
            const email = document.getElementById('reg-email').value;
            const usuario = document.getElementById('reg-usuario-generado').value;
            const password = document.getElementById('reg-password').value;
            const confirmPassword = document.getElementById('reg-confirm-password').value;
            
            // Validaciones finales
            if (password !== confirmPassword) {
                this.mostrarAlerta("Error", "Las contraseñas no coinciden.");
                return;
            }
             if (!this.validarPassword(password)) {
                this.mostrarAlerta("Contraseña Débil", "La contraseña no cumple con los requisitos de complejidad.");
                return;
            }
            if (id.length !== 9 || telefono.length !== 8) {
                this.mostrarAlerta("Datos incorrectos", "El ID debe tener 9 dígitos y el teléfono 8.");
                return;
            }

            try {
                 const existingUser = await this.dbManager.get('usuarios', id);
                 if (existingUser) {
                     this.mostrarAlerta("Error", "El ID ya está registrado en el sistema.");
                     return;
                 }
                 
                 const nuevoUsuario = { id, nombre, apellido1, apellido2, telefono, email, usuario, password };
                 await this.dbManager.add('usuarios', nuevoUsuario);
                 this.mostrarAlerta("Éxito", "Usuario creado correctamente. Ahora puede iniciar sesión.");
                 this.cerrarModal('register-modal');
                 document.getElementById('register-form').reset();
            } catch (error) {
                 this.mostrarAlerta("Error", "No se pudo crear el usuario. Verifique los datos.");
            }
        }
        
        initRegisterFormValidation() {
            const formatName = (input) => {
                let value = input.value.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, '');
                if (value.length > 0) {
                    value = value.toLowerCase().replace(/\b\w/g, l => l.toUpperCase());
                }
                input.value = value;
            };

            const formatNumeric = (input) => {
                input.value = input.value.replace(/[^0-9]/g, '');
            };

            const generateUser = () => {
                const nombre = document.getElementById('reg-nombre').value;
                const apellido1 = document.getElementById('reg-apellido1').value;
                const apellido2 = document.getElementById('reg-apellido2').value;
                if (nombre && apellido1 && apellido2) {
                    const usuarioGenerado = (nombre.charAt(0) + apellido1 + apellido2.charAt(0)).toUpperCase();
                    document.getElementById('reg-usuario-generado').value = usuarioGenerado;
                }
            };
            
            document.getElementById('reg-nombre').addEventListener('input', (e) => { formatName(e.target); generateUser(); });
            document.getElementById('reg-apellido1').addEventListener('input', (e) => { formatName(e.target); generateUser(); });
            document.getElementById('reg-apellido2').addEventListener('input', (e) => { formatName(e.target); generateUser(); });
            document.getElementById('reg-id').addEventListener('input', (e) => formatNumeric(e.target));
            document.getElementById('reg-telefono').addEventListener('input', (e) => formatNumeric(e.target));
            document.getElementById('reg-email').addEventListener('input', (e) => {
                e.target.value = e.target.value.toLowerCase();
            });
             document.getElementById('login-usuario').addEventListener('input', (e) => {
                e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '');
            });
        }
        
        validarPassword(password) {
            const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{10,}$/;
            return regex.test(password);
        }

        // --- Lógica de Parqueo ---
        
        generarNomenclaturaEspacios() {
            let espacios = [];
            const sectores = { 'i': 10, 'c': 15, 'd': 10, 'f': 8 }; // Ejemplo: 10 espacios para izquierda, 15 para central, etc.
            for (const prefijo in sectores) {
                for (let i = 1; i <= sectores[prefijo]; i++) {
                    espacios.push(`${prefijo}-${String(i).padStart(2, '0')}`);
                }
            }
            return espacios;
        }

        async renderizarParqueo() {
            const layout = document.getElementById('parking-layout');
            layout.innerHTML = '';
            const ocupados = await this.dbManager.getAll('parqueo');
            
            this.espacios.forEach(id => {
                const div = document.createElement('div');
                div.classList.add('parking-space');
                div.dataset.id = id;
                
                const ocupado = ocupados.find(o => o.espacioId === id);

                if (ocupado) {
                    div.classList.add('ocupado');
                    div.innerHTML = `
                        <span>${id.toUpperCase()}</span>
                        <img src="./img/auto.png" alt="Auto" class="car-image">
                        <span>${ocupado.placa}</span>
                    `;
                    div.addEventListener('click', () => this.mostrarFactura(id));
                } else {
                    div.classList.add('disponible');
                    div.textContent = id.toUpperCase();
                    div.addEventListener('click', () => {
                        this.currentEspacioId = id;
                        document.getElementById('ocupar-modal-title').textContent = `Registrar Vehículo en Espacio ${id.toUpperCase()}`;
                        this.abrirModal('ocupar-espacio-modal');
                    });
                }
                layout.appendChild(div);
            });
            this.actualizarHeader();
        }

        async handleOcuparEspacio(e) {
            e.preventDefault();
            const placa = document.getElementById('placa-vehiculo').value.toUpperCase();
            const esMensual = document.getElementById('cliente-mensual').checked;
            
            if (!placa) {
                this.mostrarAlerta("Dato Requerido", "Debe ingresar el número de placa.");
                return;
            }

            const registro = {
                espacioId: this.currentEspacioId,
                placa: placa,
                fechaEntrada: new Date(),
                esMensual: esMensual
            };

            try {
                await this.dbManager.add('parqueo', registro);
                this.cerrarModal('ocupar-espacio-modal');
                document.getElementById('ocupar-espacio-form').reset();
                this.renderizarParqueo();
            } catch (error) {
                this.mostrarAlerta("Error", "No se pudo registrar el vehículo.");
            }
        }
        
        async mostrarFactura(espacioId) {
            const registro = await this.dbManager.get('parqueo', espacioId);
            if (!registro) return;
            
            const fechaEntrada = new Date(registro.fechaEntrada);
            const fechaSalida = new Date();
            
            // Calcular duración
            const duracionMs = fechaSalida - fechaEntrada;
            const duracionHoras = duracionMs / (1000 * 60 * 60);

            const { total, subtotal, iva } = this.calcularTarifa(duracionHoras, registro.esMensual);

            // Poblar el modal de la factura
            document.getElementById('ticket-placa').textContent = registro.placa;
            document.getElementById('ticket-espacio').textContent = espacioId.toUpperCase();
            document.getElementById('ticket-fecha').textContent = fechaSalida.toLocaleDateString('es-CR');
            document.getElementById('ticket-hora-entrada').textContent = fechaEntrada.toLocaleTimeString('en-US', { hour12: true });
            document.getElementById('ticket-hora-salida').textContent = fechaSalida.toLocaleTimeString('en-US', { hour12: true });
            document.getElementById('ticket-duracion').textContent = `${duracionHoras.toFixed(2)} horas`;
            document.getElementById('ticket-subtotal').textContent = subtotal.toFixed(2);
            document.getElementById('ticket-iva').textContent = iva.toFixed(2);
            document.getElementById('ticket-total').textContent = total.toFixed(2);
            
            // Guardar el ID del espacio para el botón de desocupar
            document.getElementById('btn-desocupar').dataset.espacioId = espacioId;
            document.getElementById('btn-desocupar').onclick = () => this.handleDesocuparEspacio(espacioId);

            this.abrirModal('factura-modal');
        }

        async handleDesocuparEspacio(espacioId) {
            try {
                await this.dbManager.delete('parqueo', espacioId);
                this.cerrarModal('factura-modal');
                this.mostrarAlerta("Proceso Completado", `El espacio ${espacioId.toUpperCase()} ha sido liberado.`);
                this.renderizarParqueo();
            } catch (error) {
                this.mostrarAlerta("Error", "No se pudo liberar el espacio.");
            }
        }
        
        calcularTarifa(horas, esMensual) {
            if (esMensual) {
                return this.calcularDesglose(20000);
            }
            
            let tarifaTotal = 0;
            if (horas <= 1) { // Tiempo mínimo aplica por hora
                tarifaTotal = 1000;
            } else if (horas > 1 && horas < 3) {
                tarifaTotal = Math.ceil(horas) * 1000; // 1000 por cada hora completa
            } else if (horas >= 3 && horas < 4) {
                tarifaTotal = 2500; // Tarifa fija
            } else if (horas >= 4 && horas < 24) {
                tarifaTotal = 3500; // Tarifa fija de 1 día
            } else { // Más de 24 horas
                const dias = Math.ceil(horas / 24);
                tarifaTotal = dias * 3500;
            }
            
            return this.calcularDesglose(tarifaTotal);
        }
        
        calcularDesglose(totalConIVA) {
            const subtotal = totalConIVA / 1.13;
            const iva = totalConIVA - subtotal;
            return { total: totalConIVA, subtotal, iva };
        }

        async actualizarHeader() {
            const ocupados = await this.dbManager.getAll('parqueo');
            const totalEspacios = this.espacios.length;
            const numOcupados = ocupados.length;
            const numDisponibles = totalEspacios - numOcupados;

            document.getElementById('espacios-disponibles').textContent = numDisponibles;
            document.getElementById('espacios-ocupados').textContent = numOcupados;
        }
        
        // --- Utilidades de UI (Modales) ---
        
        abrirModal(modalId) {
            document.getElementById(modalId).style.display = 'block';
        }

        cerrarModal(modalId) {
            document.getElementById(modalId).style.display = 'none';
        }
        
        mostrarAlerta(titulo, mensaje) {
            document.getElementById('custom-alert-title').textContent = titulo;
            document.getElementById('custom-alert-message').textContent = mensaje;
            this.abrirModal('custom-alert-modal');
        }
    }

    // Iniciar la aplicación
    new SistemaParqueo();

});