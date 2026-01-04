/**
 * Главное приложение генеалогического древа
 */
class FamilyTreeApp {
    constructor() {
        this.parser = null;
        this.visualization = null;
        this.currentPerson = null;

        this.init();
    }

    /**
     * Инициализация приложения
     */
    init() {
        this.bindEvents();
        this.setupDragAndDrop();
    }

    /**
     * Привязка обработчиков событий
     */
    bindEvents() {
        // Загрузка файла
        const fileInputs = document.querySelectorAll('#file-input, #file-input-main');
        fileInputs.forEach(input => {
            input.addEventListener('change', (e) => this.handleFileSelect(e));
        });

        // Кнопки управления
        document.getElementById('zoom-in')?.addEventListener('click', () => {
            this.visualization?.zoomIn();
        });

        document.getElementById('zoom-out')?.addEventListener('click', () => {
            this.visualization?.zoomOut();
        });

        document.getElementById('reset-view')?.addEventListener('click', () => {
            this.visualization?.resetView();
        });

        // Переключение вида
        document.getElementById('view-tree')?.addEventListener('click', () => {
            this.setViewMode('tree');
        });

        document.getElementById('view-radial')?.addEventListener('click', () => {
            this.setViewMode('radial');
        });

        // Поиск
        document.getElementById('search-input')?.addEventListener('input', (e) => {
            this.handleSearch(e.target.value);
        });

        document.getElementById('search-btn')?.addEventListener('click', () => {
            const query = document.getElementById('search-input').value;
            this.handleSearch(query);
        });

        // Закрытие боковой панели
        document.getElementById('sidebar-close')?.addEventListener('click', () => {
            this.closeSidebar();
        });

        // Клик вне боковой панели
        document.addEventListener('click', (e) => {
            const sidebar = document.getElementById('sidebar');
            if (sidebar.classList.contains('open') && !sidebar.contains(e.target)) {
                this.closeSidebar();
            }
        });

        // Мобильная навигация
        document.getElementById('mobile-search-btn')?.addEventListener('click', () => {
            this.openSearchModal();
        });

        document.getElementById('mobile-center-btn')?.addEventListener('click', () => {
            this.visualization?.resetView();
        });

        document.getElementById('mobile-stats-btn')?.addEventListener('click', () => {
            this.openStatsModal();
        });

        // Закрытие модальных окон
        document.getElementById('search-modal-close')?.addEventListener('click', () => {
            this.closeModal('search-modal');
        });

        document.getElementById('stats-modal-close')?.addEventListener('click', () => {
            this.closeModal('stats-modal');
        });

        // Мобильный поиск
        document.getElementById('mobile-search-input')?.addEventListener('input', (e) => {
            this.handleMobileSearch(e.target.value);
        });

        // Закрытие модальных окон по клику вне
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    modal.classList.remove('open');
                }
            });
        });
    }

    /**
     * Настройка drag and drop
     */
    setupDragAndDrop() {
        const welcomeScreen = document.getElementById('welcome-screen');
        const treeContainer = document.getElementById('tree-container');

        const handleDragOver = (e) => {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.classList.add('drag-over');
        };

        const handleDragLeave = (e) => {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.classList.remove('drag-over');
        };

        const handleDrop = (e) => {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.classList.remove('drag-over');

            const files = e.dataTransfer.files;
            if (files.length > 0) {
                this.loadFile(files[0]);
            }
        };

        [welcomeScreen, treeContainer].forEach(el => {
            if (el) {
                el.addEventListener('dragover', handleDragOver);
                el.addEventListener('dragleave', handleDragLeave);
                el.addEventListener('drop', handleDrop);
            }
        });
    }

    /**
     * Обработка выбора файла
     */
    handleFileSelect(event) {
        const file = event.target.files[0];
        if (file) {
            this.loadFile(file);
        }
    }

    /**
     * Загрузка файла
     */
    loadFile(file) {
        if (!file.name.endsWith('.xml')) {
            alert('Пожалуйста, выберите XML-файл');
            return;
        }

        const reader = new FileReader();

        reader.onload = (e) => {
            try {
                this.processXML(e.target.result);
            } catch (error) {
                console.error('Ошибка загрузки:', error);
                alert('Ошибка при обработке файла: ' + error.message);
            }
        };

        reader.onerror = () => {
            alert('Ошибка чтения файла');
        };

        reader.readAsText(file, 'UTF-8');
    }

    /**
     * Обработка XML
     */
    processXML(xmlString) {
        // Парсинг
        this.parser = new FamilyTreeParser();
        const data = this.parser.parse(xmlString);

        console.log('Загружено:', data);

        // Показываем интерфейс
        document.getElementById('welcome-screen').style.display = 'none';
        document.getElementById('tree-container').style.display = 'block';
        document.getElementById('toolbar').style.display = 'flex';
        document.getElementById('mobile-nav').style.display = 'flex';

        // Инициализируем визуализацию
        this.visualization = new FamilyTreeVisualization('tree-svg');
        this.visualization.loadData(this.parser);

        // Настраиваем обработчики
        this.visualization.onNodeClick = (person) => {
            this.showPersonDetails(person.id);
        };

        // Обновляем статистику
        this.updateStats();
    }

    /**
     * Обновление статистики
     */
    updateStats() {
        if (!this.parser) return;

        const stats = this.parser.getStatistics();

        const statsEl = document.getElementById('stats');
        if (statsEl) {
            statsEl.innerHTML = `
                <span>${stats.totalPersons} персон</span>
                <span>•</span>
                <span>${stats.generations} поколений</span>
                ${stats.earliestYear ? `<span>•</span><span>${stats.earliestYear}–${stats.latestYear}</span>` : ''}
            `;
        }
    }

    /**
     * Переключение режима отображения
     */
    setViewMode(mode) {
        document.querySelectorAll('.view-btn').forEach(btn => {
            btn.classList.remove('active');
        });

        if (mode === 'tree') {
            document.getElementById('view-tree')?.classList.add('active');
        } else {
            document.getElementById('view-radial')?.classList.add('active');
        }

        this.visualization?.setViewMode(mode);
    }

    /**
     * Обработка поиска
     */
    handleSearch(query) {
        if (!this.parser || !query.trim()) {
            this.visualization?.clearHighlight();
            return;
        }

        const results = this.parser.searchPersons(query);
        const ids = results.map(p => p.id);

        this.visualization?.highlightNodes(ids);

        // Если найден один результат, фокусируемся на нём
        if (results.length === 1) {
            this.visualization?.focusOnNode(results[0].id);
        }
    }

    /**
     * Обработка мобильного поиска
     */
    handleMobileSearch(query) {
        const resultsContainer = document.getElementById('search-results');
        if (!resultsContainer) return;

        if (!this.parser || !query.trim()) {
            resultsContainer.innerHTML = '';
            return;
        }

        const results = this.parser.searchPersons(query).slice(0, 20);

        resultsContainer.innerHTML = results.map(person => `
            <div class="search-result-item" data-id="${person.id}">
                <div class="search-result-icon ${person.sex === 'М' ? 'male' : 'female'}"
                     style="background: ${person.sex === 'М' ? 'var(--male-color)' : 'var(--female-color)'}">
                    ${(person.firstName || person.fullname).charAt(0)}
                </div>
                <div class="search-result-info">
                    <h4>${person.fullname}</h4>
                    <p>${this.formatDates(person)}</p>
                </div>
            </div>
        `).join('');

        // Обработчики клика
        resultsContainer.querySelectorAll('.search-result-item').forEach(item => {
            item.addEventListener('click', () => {
                const id = item.dataset.id;
                this.closeModal('search-modal');
                this.visualization?.focusOnNode(id);
                this.showPersonDetails(id);
            });
        });
    }

    /**
     * Показ деталей персоны
     */
    showPersonDetails(personId) {
        if (!this.parser) return;

        const details = this.parser.getPersonDetails(personId);
        if (!details) return;

        this.currentPerson = details;

        const container = document.getElementById('person-details');
        if (!container) return;

        container.innerHTML = this.renderPersonDetails(details);

        // Добавляем обработчики для родственников
        container.querySelectorAll('.relative-item').forEach(item => {
            item.addEventListener('click', () => {
                const id = item.dataset.id;
                this.visualization?.focusOnNode(id);
                this.showPersonDetails(id);
            });
        });

        // Открываем боковую панель
        document.getElementById('sidebar')?.classList.add('open');
    }

    /**
     * Рендеринг деталей персоны
     */
    renderPersonDetails(person) {
        const sex = person.sex === 'М' ? 'male' : 'female';
        const icon = person.sex === 'М' ? '♂' : '♀';

        let html = `
            <div class="person-header">
                <div class="person-avatar ${sex}">
                    ${(person.firstName || person.fullname).charAt(0)}
                </div>
                <h2 class="person-name">${person.fullname}</h2>
                <div class="person-dates-main">${this.formatDates(person)}</div>
            </div>
        `;

        // Основная информация
        html += `<div class="person-section">
            <h3 class="person-section-title">Основная информация</h3>`;

        if (person.occupation) {
            html += `<div class="person-info-item">
                <span class="person-info-label">Род занятий</span>
                <span class="person-info-value">${person.occupation}</span>
            </div>`;
        }

        if (person.places.birth) {
            html += `<div class="person-info-item">
                <span class="person-info-label">Место рождения</span>
                <span class="person-info-value">${person.places.birth.name}</span>
            </div>`;
        }

        if (person.places.residence) {
            html += `<div class="person-info-item">
                <span class="person-info-label">Проживание</span>
                <span class="person-info-value">${person.places.residence.name}</span>
            </div>`;
        }

        if (person.places.death) {
            html += `<div class="person-info-item">
                <span class="person-info-label">Место смерти</span>
                <span class="person-info-value">${person.places.death.name}</span>
            </div>`;
        }

        if (person.deathReason) {
            html += `<div class="person-info-item">
                <span class="person-info-label">Причина смерти</span>
                <span class="person-info-value">${person.deathReason}</span>
            </div>`;
        }

        if (person.lifespan) {
            html += `<div class="person-info-item">
                <span class="person-info-label">Прожил(а)</span>
                <span class="person-info-value">${person.lifespan}</span>
            </div>`;
        }

        html += `</div>`;

        // Комментарий
        if (person.comment) {
            html += `<div class="person-section">
                <h3 class="person-section-title">Примечания</h3>
                <p style="font-size: 0.9rem; line-height: 1.5;">${person.comment}</p>
            </div>`;
        }

        // Родители
        if (person.parents.length > 0) {
            html += `<div class="person-section">
                <h3 class="person-section-title">Родители</h3>
                <ul class="relatives-list">
                    ${person.parents.map(p => this.renderRelativeItem(p)).join('')}
                </ul>
            </div>`;
        }

        // Супруги
        if (person.spouses.length > 0) {
            html += `<div class="person-section">
                <h3 class="person-section-title">Супруг(а)</h3>
                <ul class="relatives-list">
                    ${person.spouses.map(p => this.renderRelativeItem(p)).join('')}
                </ul>
            </div>`;
        }

        // Дети
        if (person.children.length > 0) {
            html += `<div class="person-section">
                <h3 class="person-section-title">Дети (${person.children.length})</h3>
                <ul class="relatives-list">
                    ${person.children.map(p => this.renderRelativeItem(p)).join('')}
                </ul>
            </div>`;
        }

        // Братья и сёстры
        if (person.siblings.length > 0) {
            html += `<div class="person-section">
                <h3 class="person-section-title">Братья и сёстры</h3>
                <ul class="relatives-list">
                    ${person.siblings.map(p => this.renderRelativeItem(p)).join('')}
                </ul>
            </div>`;
        }

        return html;
    }

    /**
     * Рендеринг элемента родственника
     */
    renderRelativeItem(person) {
        const sex = person.sex === 'М' ? 'male' : 'female';
        return `
            <li class="relative-item" data-id="${person.id}">
                <div class="relative-icon ${sex}">
                    ${(person.firstName || person.fullname).charAt(0)}
                </div>
                <div class="relative-info">
                    <div class="relative-name">${person.fullname}</div>
                    <div class="relative-relation">${this.formatDates(person)}</div>
                </div>
            </li>
        `;
    }

    /**
     * Форматирование дат
     */
    formatDates(person) {
        const birth = this.parseYear(person.birthDate);
        const death = this.parseYear(person.deathDate);

        if (birth < 9999 && death < 9999) {
            return `${birth}–${death}`;
        } else if (birth < 9999) {
            return `р. ${birth}`;
        } else if (death < 9999) {
            return `ум. ${death}`;
        }
        return '';
    }

    /**
     * Парсинг года
     */
    parseYear(dateStr) {
        if (!dateStr) return 9999;

        const match = dateStr.match(/(\d{4})/);
        if (match) return parseInt(match[1]);

        const approxMatch = dateStr.match(/Предположительно\s*(\d{4})/);
        if (approxMatch) return parseInt(approxMatch[1]);

        return 9999;
    }

    /**
     * Закрытие боковой панели
     */
    closeSidebar() {
        document.getElementById('sidebar')?.classList.remove('open');
    }

    /**
     * Открытие модального окна поиска
     */
    openSearchModal() {
        document.getElementById('search-modal')?.classList.add('open');
        document.getElementById('mobile-search-input')?.focus();
    }

    /**
     * Открытие модального окна статистики
     */
    openStatsModal() {
        if (!this.parser) return;

        const stats = this.parser.getStatistics();
        const body = document.getElementById('stats-modal-body');

        if (body) {
            body.innerHTML = `
                <div class="stats-grid">
                    <div class="stats-card">
                        <div class="stats-card-value">${stats.totalPersons}</div>
                        <div class="stats-card-label">Всего персон</div>
                    </div>
                    <div class="stats-card">
                        <div class="stats-card-value">${stats.generations}</div>
                        <div class="stats-card-label">Поколений</div>
                    </div>
                    <div class="stats-card">
                        <div class="stats-card-value">${stats.males}</div>
                        <div class="stats-card-label">Мужчин</div>
                    </div>
                    <div class="stats-card">
                        <div class="stats-card-value">${stats.females}</div>
                        <div class="stats-card-label">Женщин</div>
                    </div>
                    <div class="stats-card">
                        <div class="stats-card-value">${stats.uniqueSurnames}</div>
                        <div class="stats-card-label">Фамилий</div>
                    </div>
                    <div class="stats-card">
                        <div class="stats-card-value">${stats.places}</div>
                        <div class="stats-card-label">Мест</div>
                    </div>
                </div>
                ${stats.earliestYear ? `
                <div style="margin-top: 20px; text-align: center; color: var(--text-muted);">
                    Период: ${stats.earliestYear}–${stats.latestYear} (${stats.timespan} лет)
                </div>
                ` : ''}
                ${stats.surnames.length > 0 ? `
                <div style="margin-top: 20px;">
                    <h4 style="margin-bottom: 10px;">Фамилии:</h4>
                    <p style="font-size: 0.9rem; color: var(--text-muted);">
                        ${stats.surnames.sort().join(', ')}
                    </p>
                </div>
                ` : ''}
            `;
        }

        document.getElementById('stats-modal')?.classList.add('open');
    }

    /**
     * Закрытие модального окна
     */
    closeModal(modalId) {
        document.getElementById(modalId)?.classList.remove('open');
    }
}

// Запуск приложения при загрузке страницы
document.addEventListener('DOMContentLoaded', () => {
    window.app = new FamilyTreeApp();
});
