const DAY_MS = 24 * 60 * 60 * 1000;

const parseExactBirthday = (person) => {
    const precision = String(person?.date_of_birth_precision || '').toLowerCase();
    if (person?.date_of_birth_approximate === true || ['year', 'approximate', 'unknown'].includes(precision)) return null;

    const raw = person?.date_of_birth || person?.birth_date;
    const match = String(raw || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/);
    if (!match) return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
    return { month, day };
};

const startOfLocalDayAsUtc = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

export const getUpcomingBirthdays = (people, { today = new Date(), daysAhead = 365 } = {}) => {
    const todayUtc = startOfLocalDayAsUtc(today);

    return (people || []).flatMap((person) => {
        if (person?.is_alive === false || person?.status === 'deceased' || person?.life_status === 'deceased') return [];
        const birthday = parseExactBirthday(person);
        if (!birthday) return [];

        let nextDate = new Date(today.getFullYear(), birthday.month - 1, birthday.day);
        if (startOfLocalDayAsUtc(nextDate) < todayUtc) {
            nextDate = new Date(today.getFullYear() + 1, birthday.month - 1, birthday.day);
        }

        const daysUntil = Math.round((startOfLocalDayAsUtc(nextDate) - todayUtc) / DAY_MS);
        if (daysUntil > daysAhead) return [];
        return [{ person, date: nextDate, daysUntil }];
    }).sort((a, b) => a.daysUntil - b.daysUntil || getPersonSortName(a.person).localeCompare(getPersonSortName(b.person)));
};

const getPersonSortName = (person) =>
    String(person?.full_name || `${person?.first_name || ''} ${person?.last_name || ''}`.trim()).toLocaleLowerCase();
