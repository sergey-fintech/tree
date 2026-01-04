/**
 * Парсер XML-файлов формата "Древо Жизни" (Agelong Tree)
 */
class FamilyTreeParser {
    constructor() {
        this.persons = new Map();
        this.events = new Map();
        this.places = new Map();
        this.relationships = [];
    }

    /**
     * Парсинг XML-файла
     * @param {string} xmlString - XML-строка
     * @returns {Object} - Данные генеалогического древа
     */
    parse(xmlString) {
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(xmlString, 'text/xml');

        // Проверка на ошибки парсинга
        const parseError = xmlDoc.querySelector('parsererror');
        if (parseError) {
            throw new Error('Ошибка парсинга XML: ' + parseError.textContent);
        }

        // Получение корневого элемента
        const root = xmlDoc.querySelector('agelongtree');
        if (!root) {
            throw new Error('Неверный формат файла: не найден корневой элемент agelongtree');
        }

        // Парсинг метаданных
        const metadata = this.parseMetadata(root);

        // Парсинг мест
        this.parsePlaces(xmlDoc);

        // Парсинг персон
        this.parsePersons(xmlDoc);

        // Парсинг событий
        this.parseEvents(xmlDoc);

        // Построение связей
        this.buildRelationships();

        return {
            metadata,
            persons: Array.from(this.persons.values()),
            events: Array.from(this.events.values()),
            places: Array.from(this.places.values()),
            relationships: this.relationships,
            tree: this.buildTree()
        };
    }

    /**
     * Парсинг метаданных
     */
    parseMetadata(root) {
        return {
            guid: root.getAttribute('guid'),
            lang: root.getAttribute('lang'),
            dataLang: root.getAttribute('datalang'),
            date: root.getAttribute('date'),
            dateFormat: root.getAttribute('dateformat')
        };
    }

    /**
     * Парсинг мест
     */
    parsePlaces(xmlDoc) {
        const placesElements = xmlDoc.querySelectorAll('places > place');
        placesElements.forEach(placeEl => {
            const place = {
                id: placeEl.getAttribute('id'),
                fullname: placeEl.getAttribute('fullname'),
                name: placeEl.getAttribute('name'),
                nameshort: placeEl.getAttribute('nameshort')
            };
            this.places.set(place.id, place);
        });
    }

    /**
     * Парсинг персон
     */
    parsePersons(xmlDoc) {
        const personsElements = xmlDoc.querySelectorAll('persons > person');

        personsElements.forEach(personEl => {
            const person = this.parsePersonElement(personEl);
            this.persons.set(person.id, person);
        });
    }

    /**
     * Парсинг элемента персоны
     */
    parsePersonElement(personEl) {
        const id = personEl.getAttribute('id');

        const person = {
            id,
            sex: personEl.getAttribute('sex'),
            fullname: personEl.getAttribute('fullname') || 'Неизвестно',
            surname: personEl.getAttribute('sn'),
            maidenSurname: personEl.getAttribute('msn'),
            firstName: personEl.getAttribute('fn'),
            middleName: personEl.getAttribute('mn'),
            occupation: personEl.getAttribute('occu'),
            birthDate: personEl.getAttribute('bdate'),
            deathDate: personEl.getAttribute('ddate'),
            lifespan: personEl.getAttribute('lifespan'),
            deathReason: personEl.getAttribute('dreason'),
            places: {},
            relatives: [],
            events: [],
            comment: ''
        };

        // Парсинг мест
        const placeEl = personEl.querySelector(':scope > place');
        if (placeEl) {
            person.places.residence = {
                id: placeEl.getAttribute('id'),
                name: placeEl.textContent
            };
        }

        const bplaceEl = personEl.querySelector(':scope > bplace');
        if (bplaceEl) {
            person.places.birth = {
                id: bplaceEl.getAttribute('id'),
                name: bplaceEl.textContent
            };
        }

        const dplaceEl = personEl.querySelector(':scope > dplace');
        if (dplaceEl) {
            person.places.death = {
                id: dplaceEl.getAttribute('id'),
                name: dplaceEl.textContent
            };
        }

        const burplaceEl = personEl.querySelector(':scope > burplace');
        if (burplaceEl) {
            person.places.burial = {
                id: burplaceEl.getAttribute('id'),
                name: burplaceEl.textContent
            };
        }

        // Парсинг комментария
        const commentEl = personEl.querySelector(':scope > comment');
        if (commentEl) {
            person.comment = commentEl.textContent;
        }

        // Парсинг родственников из тега nearest
        const nearestEl = personEl.querySelector(':scope > nearest');
        if (nearestEl) {
            this.parseNearestRelatives(nearestEl, person);
        }

        return person;
    }

    /**
     * Парсинг ближайших родственников
     */
    parseNearestRelatives(nearestEl, person) {
        const relativeElements = nearestEl.querySelectorAll(':scope > person');

        relativeElements.forEach(relEl => {
            const relative = {
                id: relEl.getAttribute('id'),
                relation: relEl.getAttribute('rel'),
                relationCode: relEl.getAttribute('relcode'),
                fullname: relEl.getAttribute('fullname')
            };

            person.relatives.push(relative);

            // Рекурсивный парсинг детей (для структуры супруг -> дети)
            const childElements = relEl.querySelectorAll(':scope > person');
            childElements.forEach(childEl => {
                const child = {
                    id: childEl.getAttribute('id'),
                    relation: childEl.getAttribute('rel'),
                    relationCode: childEl.getAttribute('relcode'),
                    fullname: childEl.getAttribute('fullname'),
                    throughSpouse: relative.id
                };
                person.relatives.push(child);
            });
        });
    }

    /**
     * Парсинг событий
     */
    parseEvents(xmlDoc) {
        const eventsElements = xmlDoc.querySelectorAll('events > event');

        eventsElements.forEach(eventEl => {
            const event = {
                id: eventEl.getAttribute('id'),
                type: eventEl.getAttribute('type'),
                date: eventEl.getAttribute('date'),
                daysLeft: eventEl.getAttribute('daysleft'),
                passed: eventEl.getAttribute('passed'),
                deathReason: eventEl.getAttribute('deathreason'),
                place: null,
                persons: []
            };

            // Место события
            const placeEl = eventEl.querySelector('place');
            if (placeEl) {
                event.place = {
                    id: placeEl.getAttribute('id'),
                    name: placeEl.textContent
                };
            }

            // Персоны события
            const personElements = eventEl.querySelectorAll('persons > person');
            personElements.forEach(personEl => {
                event.persons.push({
                    id: personEl.getAttribute('id'),
                    role: personEl.getAttribute('role'),
                    fullname: personEl.textContent
                });
            });

            this.events.set(event.id, event);
        });
    }

    /**
     * Построение связей между персонами
     */
    buildRelationships() {
        this.persons.forEach(person => {
            person.relatives.forEach(relative => {
                const relCode = relative.relationCode;

                // Определяем тип связи
                let type = 'unknown';
                let direction = 'none';

                switch(relCode) {
                    case 'F': // Отец
                        type = 'parent';
                        direction = 'up';
                        break;
                    case 'M': // Мать
                        type = 'parent';
                        direction = 'up';
                        break;
                    case 'S': // Сын
                        type = 'child';
                        direction = 'down';
                        break;
                    case 'D': // Дочь
                        type = 'child';
                        direction = 'down';
                        break;
                    case 'A': // Муж
                        type = 'spouse';
                        break;
                    case 'B': // Жена
                        type = 'spouse';
                        break;
                    case 'FS': // Брат
                        type = 'sibling';
                        break;
                    case 'FD': // Сестра
                        type = 'sibling';
                        break;
                    case 'G': // Приёмный отец
                        type = 'adoptive_parent';
                        direction = 'up';
                        break;
                    case 'T': // Приёмный ребенок
                        type = 'adopted_child';
                        direction = 'down';
                        break;
                }

                this.relationships.push({
                    from: person.id,
                    to: relative.id,
                    type,
                    direction,
                    relationName: relative.relation,
                    throughSpouse: relative.throughSpouse
                });
            });
        });
    }

    /**
     * Построение древовидной структуры
     */
    buildTree() {
        const persons = Array.from(this.persons.values());

        // Найти корневую персону (самый ранний предок или персону без родителей)
        const personsWithParents = new Set();
        const parentChildLinks = [];

        this.relationships.forEach(rel => {
            if (rel.type === 'parent') {
                personsWithParents.add(rel.from);
                parentChildLinks.push({ parent: rel.to, child: rel.from });
            }
            if (rel.type === 'child') {
                personsWithParents.add(rel.to);
                parentChildLinks.push({ parent: rel.from, child: rel.to });
            }
        });

        // Поиск всех персон без родителей (потенциальные корни)
        const rootCandidates = persons.filter(p => !personsWithParents.has(p.id));

        // Построение иерархии
        const buildHierarchy = (personId, visited = new Set()) => {
            if (visited.has(personId)) return null;
            visited.add(personId);

            const person = this.persons.get(personId);
            if (!person) return null;

            // Найти детей
            const children = [];
            this.relationships.forEach(rel => {
                if ((rel.type === 'child' && rel.from === personId) ||
                    (rel.type === 'parent' && rel.to === personId)) {
                    const childId = rel.type === 'child' ? rel.to : rel.from;
                    if (!visited.has(childId)) {
                        const childNode = buildHierarchy(childId, visited);
                        if (childNode) children.push(childNode);
                    }
                }
            });

            // Найти супруга(ов)
            const spouses = [];
            this.relationships.forEach(rel => {
                if (rel.type === 'spouse' && rel.from === personId) {
                    const spouse = this.persons.get(rel.to);
                    if (spouse) {
                        spouses.push({
                            id: spouse.id,
                            fullname: spouse.fullname,
                            sex: spouse.sex,
                            birthDate: spouse.birthDate,
                            deathDate: spouse.deathDate
                        });
                    }
                }
            });

            return {
                id: person.id,
                fullname: person.fullname,
                sex: person.sex,
                birthDate: person.birthDate,
                deathDate: person.deathDate,
                places: person.places,
                occupation: person.occupation,
                spouses,
                children: children.sort((a, b) => {
                    const dateA = this.parseYear(a.birthDate);
                    const dateB = this.parseYear(b.birthDate);
                    return dateA - dateB;
                })
            };
        };

        // Строим деревья от каждого корневого кандидата
        const trees = [];
        const visited = new Set();

        rootCandidates.forEach(root => {
            if (!visited.has(root.id)) {
                const tree = buildHierarchy(root.id, visited);
                if (tree) trees.push(tree);
            }
        });

        return trees;
    }

    /**
     * Парсинг года из даты
     */
    parseYear(dateStr) {
        if (!dateStr) return 9999;

        // Обработка разных форматов дат
        const match = dateStr.match(/(\d{4})/);
        if (match) {
            return parseInt(match[1]);
        }

        // Обработка "Предположительно YYYY"
        const approxMatch = dateStr.match(/Предположительно\s*(\d{4})/);
        if (approxMatch) {
            return parseInt(approxMatch[1]);
        }

        return 9999;
    }

    /**
     * Получение статистики
     */
    getStatistics() {
        const persons = Array.from(this.persons.values());
        const males = persons.filter(p => p.sex === 'М');
        const females = persons.filter(p => p.sex === 'Ж');

        // Вычисление поколений
        const generations = this.calculateGenerations();

        // Самая ранняя дата
        let earliestYear = Infinity;
        let latestYear = -Infinity;

        persons.forEach(p => {
            const birthYear = this.parseYear(p.birthDate);
            if (birthYear < 9999 && birthYear < earliestYear) {
                earliestYear = birthYear;
            }
            if (birthYear < 9999 && birthYear > latestYear) {
                latestYear = birthYear;
            }
        });

        // Уникальные фамилии
        const surnames = new Set();
        persons.forEach(p => {
            if (p.surname) surnames.add(p.surname);
            if (p.maidenSurname) surnames.add(p.maidenSurname);
        });

        return {
            totalPersons: persons.length,
            males: males.length,
            females: females.length,
            generations: generations,
            earliestYear: earliestYear < Infinity ? earliestYear : null,
            latestYear: latestYear > -Infinity ? latestYear : null,
            timespan: earliestYear < Infinity && latestYear > -Infinity ?
                latestYear - earliestYear : null,
            uniqueSurnames: surnames.size,
            surnames: Array.from(surnames),
            places: this.places.size
        };
    }

    /**
     * Вычисление количества поколений
     */
    calculateGenerations() {
        const persons = Array.from(this.persons.values());
        const generations = new Map();

        // Находим всех без родителей
        const personsWithParents = new Set();
        this.relationships.forEach(rel => {
            if (rel.type === 'parent') {
                personsWithParents.add(rel.from);
            }
        });

        const roots = persons.filter(p => !personsWithParents.has(p.id));

        // BFS для определения поколений
        const queue = roots.map(r => ({ id: r.id, gen: 0 }));
        const visited = new Set();

        while (queue.length > 0) {
            const { id, gen } = queue.shift();
            if (visited.has(id)) continue;
            visited.add(id);
            generations.set(id, gen);

            // Находим детей
            this.relationships.forEach(rel => {
                if ((rel.type === 'child' && rel.from === id) ||
                    (rel.type === 'parent' && rel.to === id && !visited.has(rel.from))) {
                    const childId = rel.type === 'child' ? rel.to : rel.from;
                    if (!visited.has(childId)) {
                        queue.push({ id: childId, gen: gen + 1 });
                    }
                }
            });
        }

        let maxGen = 0;
        generations.forEach(gen => {
            if (gen > maxGen) maxGen = gen;
        });

        return maxGen + 1;
    }

    /**
     * Поиск персон по имени
     */
    searchPersons(query) {
        const lowerQuery = query.toLowerCase();
        return Array.from(this.persons.values()).filter(p =>
            p.fullname.toLowerCase().includes(lowerQuery) ||
            (p.firstName && p.firstName.toLowerCase().includes(lowerQuery)) ||
            (p.surname && p.surname.toLowerCase().includes(lowerQuery)) ||
            (p.maidenSurname && p.maidenSurname.toLowerCase().includes(lowerQuery))
        );
    }

    /**
     * Получение полной информации о персоне
     */
    getPersonDetails(personId) {
        const person = this.persons.get(personId);
        if (!person) return null;

        // Собираем связанные события
        const personEvents = [];
        this.events.forEach(event => {
            const isInvolved = event.persons.some(p => p.id === personId);
            if (isInvolved) {
                personEvents.push(event);
            }
        });

        // Группируем родственников по типам
        const parents = [];
        const children = [];
        const spouses = [];
        const siblings = [];

        this.relationships.forEach(rel => {
            if (rel.from === personId) {
                const relatedPerson = this.persons.get(rel.to);
                if (relatedPerson) {
                    const info = {
                        ...relatedPerson,
                        relationName: rel.relationName
                    };

                    switch(rel.type) {
                        case 'parent':
                        case 'adoptive_parent':
                            parents.push(info);
                            break;
                        case 'child':
                        case 'adopted_child':
                            children.push(info);
                            break;
                        case 'spouse':
                            spouses.push(info);
                            break;
                        case 'sibling':
                            siblings.push(info);
                            break;
                    }
                }
            }
        });

        return {
            ...person,
            events: personEvents,
            parents,
            children: children.sort((a, b) => this.parseYear(a.birthDate) - this.parseYear(b.birthDate)),
            spouses,
            siblings
        };
    }
}

// Экспорт для использования
if (typeof module !== 'undefined' && module.exports) {
    module.exports = FamilyTreeParser;
}
