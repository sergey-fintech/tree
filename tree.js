/**
 * Визуализация генеалогического древа с использованием D3.js
 */
class FamilyTreeVisualization {
    constructor(containerId, options = {}) {
        this.container = document.getElementById(containerId);
        this.svg = d3.select(`#${containerId}`);

        this.options = {
            nodeRadius: 25,
            levelHeight: 120,
            nodeSpacing: 80,
            fontSize: 11,
            viewMode: 'tree', // 'tree' или 'radial'
            ...options
        };

        this.data = null;
        this.parser = null;
        this.zoom = null;
        this.selectedNode = null;
        this.highlightedNodes = new Set();

        this.onNodeClick = null;
        this.onNodeHover = null;

        this.initSvg();
    }

    /**
     * Инициализация SVG
     */
    initSvg() {
        const container = this.container.parentElement;
        this.width = container.clientWidth;
        this.height = container.clientHeight;

        this.svg
            .attr('width', '100%')
            .attr('height', '100%')
            .attr('viewBox', `0 0 ${this.width} ${this.height}`);

        // Группа для контента с трансформациями
        this.g = this.svg.append('g')
            .attr('class', 'tree-content');

        // Настройка zoom
        this.zoom = d3.zoom()
            .scaleExtent([0.1, 3])
            .on('zoom', (event) => {
                this.g.attr('transform', event.transform);
            });

        this.svg.call(this.zoom);

        // Обработка изменения размера окна
        window.addEventListener('resize', () => this.handleResize());
    }

    /**
     * Обработка изменения размера окна
     */
    handleResize() {
        const container = this.container.parentElement;
        this.width = container.clientWidth;
        this.height = container.clientHeight;

        this.svg.attr('viewBox', `0 0 ${this.width} ${this.height}`);

        if (this.data) {
            this.render();
        }
    }

    /**
     * Загрузка и отображение данных
     */
    loadData(parser) {
        this.parser = parser;
        this.data = {
            persons: Array.from(parser.persons.values()),
            relationships: parser.relationships
        };

        this.render();
    }

    /**
     * Рендеринг древа
     */
    render() {
        if (!this.data) return;

        // Очистка
        this.g.selectAll('*').remove();

        if (this.options.viewMode === 'radial') {
            this.renderRadial();
        } else {
            this.renderTree();
        }

        // Центрирование
        this.centerView();
    }

    /**
     * Рендеринг древовидного вида
     */
    renderTree() {
        const persons = this.data.persons;
        const relationships = this.data.relationships;

        // Создание узлов с позициями
        const nodes = this.calculateTreePositions(persons, relationships);

        // Создание связей
        const links = this.createLinks(nodes, relationships);

        // Отрисовка связей
        this.renderLinks(links);

        // Отрисовка узлов
        this.renderNodes(nodes);
    }

    /**
     * Вычисление позиций для древовидного вида
     */
    calculateTreePositions(persons, relationships) {
        // Создаём карту персон по id
        const personMap = new Map();
        persons.forEach(p => personMap.set(p.id, { ...p }));

        // Находим родительские связи
        const childToParents = new Map();
        const parentToChildren = new Map();

        relationships.forEach(rel => {
            if (rel.type === 'parent') {
                // rel.from - это ребенок, rel.to - это родитель
                if (!childToParents.has(rel.from)) {
                    childToParents.set(rel.from, []);
                }
                childToParents.get(rel.from).push(rel.to);

                if (!parentToChildren.has(rel.to)) {
                    parentToChildren.set(rel.to, []);
                }
                parentToChildren.get(rel.to).push(rel.from);
            }
            if (rel.type === 'child') {
                // rel.from - это родитель, rel.to - это ребенок
                if (!childToParents.has(rel.to)) {
                    childToParents.set(rel.to, []);
                }
                childToParents.get(rel.to).push(rel.from);

                if (!parentToChildren.has(rel.from)) {
                    parentToChildren.set(rel.from, []);
                }
                parentToChildren.get(rel.from).push(rel.to);
            }
        });

        // Определяем поколения
        const generations = new Map();
        const visited = new Set();

        // Находим корни (персоны без родителей)
        const roots = persons.filter(p => !childToParents.has(p.id) || childToParents.get(p.id).length === 0);

        // BFS для определения поколений
        const queue = roots.map(r => ({ id: r.id, gen: 0 }));

        while (queue.length > 0) {
            const { id, gen } = queue.shift();
            if (visited.has(id)) continue;
            visited.add(id);
            generations.set(id, gen);

            const children = parentToChildren.get(id) || [];
            children.forEach(childId => {
                if (!visited.has(childId)) {
                    queue.push({ id: childId, gen: gen + 1 });
                }
            });
        }

        // Для персон без связей
        persons.forEach(p => {
            if (!generations.has(p.id)) {
                generations.set(p.id, 0);
            }
        });

        // Группируем по поколениям
        const genGroups = new Map();
        generations.forEach((gen, id) => {
            if (!genGroups.has(gen)) {
                genGroups.set(gen, []);
            }
            genGroups.get(gen).push(id);
        });

        // Вычисляем позиции
        const nodes = [];
        const nodePositions = new Map();

        genGroups.forEach((ids, gen) => {
            // Сортируем по дате рождения
            ids.sort((a, b) => {
                const personA = personMap.get(a);
                const personB = personMap.get(b);
                return this.parseYear(personA.birthDate) - this.parseYear(personB.birthDate);
            });

            const totalWidth = ids.length * this.options.nodeSpacing;
            const startX = (this.width - totalWidth) / 2 + this.options.nodeSpacing / 2;

            ids.forEach((id, index) => {
                const person = personMap.get(id);
                const x = startX + index * this.options.nodeSpacing;
                const y = 100 + gen * this.options.levelHeight;

                nodes.push({
                    id: person.id,
                    x,
                    y,
                    person,
                    generation: gen
                });

                nodePositions.set(id, { x, y });
            });
        });

        // Сохраняем позиции для связей
        this.nodePositions = nodePositions;

        return nodes;
    }

    /**
     * Создание связей между узлами
     */
    createLinks(nodes, relationships) {
        const links = [];
        const nodePositions = this.nodePositions;

        relationships.forEach(rel => {
            const fromPos = nodePositions.get(rel.from);
            const toPos = nodePositions.get(rel.to);

            if (fromPos && toPos) {
                links.push({
                    source: { x: fromPos.x, y: fromPos.y },
                    target: { x: toPos.x, y: toPos.y },
                    type: rel.type
                });
            }
        });

        return links;
    }

    /**
     * Отрисовка связей
     */
    renderLinks(links) {
        const linkGroup = this.g.append('g').attr('class', 'links');

        linkGroup.selectAll('.link')
            .data(links)
            .join('path')
            .attr('class', d => `link ${d.type}`)
            .attr('d', d => {
                if (d.type === 'spouse') {
                    // Прямая линия для супругов
                    return `M${d.source.x},${d.source.y}L${d.target.x},${d.target.y}`;
                } else {
                    // Кривая для родитель-ребенок
                    const midY = (d.source.y + d.target.y) / 2;
                    return `M${d.source.x},${d.source.y}
                            C${d.source.x},${midY}
                            ${d.target.x},${midY}
                            ${d.target.x},${d.target.y}`;
                }
            });
    }

    /**
     * Отрисовка узлов
     */
    renderNodes(nodes) {
        const nodeGroup = this.g.append('g').attr('class', 'nodes');
        const self = this;

        const nodeElements = nodeGroup.selectAll('.node')
            .data(nodes)
            .join('g')
            .attr('class', d => {
                const sex = d.person.sex === 'М' ? 'male' : d.person.sex === 'Ж' ? 'female' : 'unknown';
                return `node ${sex}`;
            })
            .attr('transform', d => `translate(${d.x},${d.y})`)
            .style('cursor', 'pointer')
            .on('click', function(event, d) {
                event.stopPropagation();
                self.selectNode(d);
                if (self.onNodeClick) {
                    self.onNodeClick(d.person);
                }
            })
            .on('mouseenter', function(event, d) {
                d3.select(this).select('circle').attr('r', self.options.nodeRadius * 1.2);
                if (self.onNodeHover) {
                    self.onNodeHover(d.person, event);
                }
            })
            .on('mouseleave', function(event, d) {
                d3.select(this).select('circle').attr('r', self.options.nodeRadius);
            });

        // Круги
        nodeElements.append('circle')
            .attr('r', this.options.nodeRadius);

        // Инициал или иконка
        nodeElements.append('text')
            .attr('class', 'node-initial')
            .attr('dy', '0.35em')
            .attr('fill', 'white')
            .attr('font-size', '14px')
            .attr('font-weight', 'bold')
            .text(d => {
                const name = d.person.firstName || d.person.fullname;
                return name ? name.charAt(0).toUpperCase() : '?';
            });

        // Имя
        nodeElements.append('text')
            .attr('class', 'person-name')
            .attr('dy', this.options.nodeRadius + 15)
            .text(d => this.formatName(d.person));

        // Даты
        nodeElements.append('text')
            .attr('class', 'person-dates')
            .attr('dy', this.options.nodeRadius + 28)
            .text(d => this.formatDates(d.person));
    }

    /**
     * Рендеринг радиального вида
     */
    renderRadial() {
        const persons = this.data.persons;
        const relationships = this.data.relationships;

        const centerX = this.width / 2;
        const centerY = this.height / 2;

        // Вычисляем поколения
        const childToParents = new Map();
        const parentToChildren = new Map();

        relationships.forEach(rel => {
            if (rel.type === 'parent') {
                if (!childToParents.has(rel.from)) {
                    childToParents.set(rel.from, []);
                }
                childToParents.get(rel.from).push(rel.to);

                if (!parentToChildren.has(rel.to)) {
                    parentToChildren.set(rel.to, []);
                }
                parentToChildren.get(rel.to).push(rel.from);
            }
            if (rel.type === 'child') {
                if (!childToParents.has(rel.to)) {
                    childToParents.set(rel.to, []);
                }
                childToParents.get(rel.to).push(rel.from);

                if (!parentToChildren.has(rel.from)) {
                    parentToChildren.set(rel.from, []);
                }
                parentToChildren.get(rel.from).push(rel.to);
            }
        });

        const generations = new Map();
        const visited = new Set();
        const roots = persons.filter(p => !childToParents.has(p.id) || childToParents.get(p.id).length === 0);

        const queue = roots.map(r => ({ id: r.id, gen: 0 }));

        while (queue.length > 0) {
            const { id, gen } = queue.shift();
            if (visited.has(id)) continue;
            visited.add(id);
            generations.set(id, gen);

            const children = parentToChildren.get(id) || [];
            children.forEach(childId => {
                if (!visited.has(childId)) {
                    queue.push({ id: childId, gen: gen + 1 });
                }
            });
        }

        persons.forEach(p => {
            if (!generations.has(p.id)) {
                generations.set(p.id, 0);
            }
        });

        // Группируем по поколениям
        const genGroups = new Map();
        generations.forEach((gen, id) => {
            if (!genGroups.has(gen)) {
                genGroups.set(gen, []);
            }
            genGroups.get(gen).push(id);
        });

        const maxGen = Math.max(...generations.values());
        const radiusStep = Math.min(this.width, this.height) / (2 * (maxGen + 2));

        // Вычисляем позиции
        const nodes = [];
        const nodePositions = new Map();
        const personMap = new Map();
        persons.forEach(p => personMap.set(p.id, p));

        genGroups.forEach((ids, gen) => {
            const radius = (gen + 1) * radiusStep;
            const angleStep = (2 * Math.PI) / ids.length;

            ids.forEach((id, index) => {
                const angle = index * angleStep - Math.PI / 2;
                const x = centerX + radius * Math.cos(angle);
                const y = centerY + radius * Math.sin(angle);

                const person = personMap.get(id);
                nodes.push({
                    id: person.id,
                    x,
                    y,
                    person,
                    generation: gen
                });

                nodePositions.set(id, { x, y });
            });
        });

        this.nodePositions = nodePositions;

        // Создаем и рендерим связи и узлы
        const links = this.createLinks(nodes, relationships);
        this.renderLinks(links);
        this.renderNodes(nodes);
    }

    /**
     * Форматирование имени
     */
    formatName(person) {
        if (person.firstName) {
            const parts = [person.firstName];
            if (person.surname) parts.unshift(person.surname);
            return parts.join(' ');
        }
        // Сокращаем полное имя
        const parts = person.fullname.split(' ');
        if (parts.length > 2) {
            return `${parts[0]} ${parts[1].charAt(0)}.`;
        }
        return person.fullname;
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
            return `${birth}–`;
        } else if (death < 9999) {
            return `–${death}`;
        }
        return '';
    }

    /**
     * Парсинг года из даты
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
     * Выбор узла
     */
    selectNode(nodeData) {
        // Снимаем предыдущее выделение
        this.svg.selectAll('.node').classed('selected', false);

        // Выделяем текущий
        this.svg.selectAll('.node')
            .filter(d => d.id === nodeData.id)
            .classed('selected', true);

        this.selectedNode = nodeData;
    }

    /**
     * Подсветка узлов
     */
    highlightNodes(personIds) {
        this.highlightedNodes = new Set(personIds);

        this.svg.selectAll('.node')
            .classed('highlighted', d => this.highlightedNodes.has(d.id));
    }

    /**
     * Очистка подсветки
     */
    clearHighlight() {
        this.highlightedNodes.clear();
        this.svg.selectAll('.node').classed('highlighted', false);
    }

    /**
     * Центрирование вида
     */
    centerView() {
        const bounds = this.g.node().getBBox();

        const fullWidth = this.width;
        const fullHeight = this.height;
        const width = bounds.width;
        const height = bounds.height;

        const midX = bounds.x + width / 2;
        const midY = bounds.y + height / 2;

        const scale = 0.8 / Math.max(width / fullWidth, height / fullHeight);
        const translate = [fullWidth / 2 - scale * midX, fullHeight / 2 - scale * midY];

        const transform = d3.zoomIdentity
            .translate(translate[0], translate[1])
            .scale(Math.min(scale, 1));

        this.svg.transition().duration(500).call(this.zoom.transform, transform);
    }

    /**
     * Фокус на конкретном узле
     */
    focusOnNode(personId) {
        const pos = this.nodePositions.get(personId);
        if (!pos) return;

        const scale = 1.5;
        const translate = [
            this.width / 2 - scale * pos.x,
            this.height / 2 - scale * pos.y
        ];

        const transform = d3.zoomIdentity
            .translate(translate[0], translate[1])
            .scale(scale);

        this.svg.transition().duration(500).call(this.zoom.transform, transform);

        // Подсвечиваем узел
        this.highlightNodes([personId]);
    }

    /**
     * Увеличение масштаба
     */
    zoomIn() {
        this.svg.transition().call(this.zoom.scaleBy, 1.3);
    }

    /**
     * Уменьшение масштаба
     */
    zoomOut() {
        this.svg.transition().call(this.zoom.scaleBy, 0.7);
    }

    /**
     * Сброс вида
     */
    resetView() {
        this.centerView();
        this.clearHighlight();
    }

    /**
     * Переключение режима отображения
     */
    setViewMode(mode) {
        this.options.viewMode = mode;
        this.render();
    }
}

// Экспорт
if (typeof module !== 'undefined' && module.exports) {
    module.exports = FamilyTreeVisualization;
}
