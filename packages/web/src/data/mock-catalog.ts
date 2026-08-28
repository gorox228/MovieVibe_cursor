import type { CatalogItem } from '../lib/types'

// Демо-данные каталога: используются, когда API недоступен или не задан ключ TMDB.
// Идентификаторы жанров совпадают с числовыми id TMDB, поэтому genreNames()
// работает и для реальных ответов API, и для мок-карточек.
export const MOCK_GENRES: { id: number; name: string }[] = [
  { id: 28, name: 'Боевик' },
  { id: 12, name: 'Приключения' },
  { id: 16, name: 'Мультфильм' },
  { id: 35, name: 'Комедия' },
  { id: 80, name: 'Криминал' },
  { id: 99, name: 'Документальный' },
  { id: 18, name: 'Драма' },
  { id: 10751, name: 'Семейный' },
  { id: 14, name: 'Фэнтези' },
  { id: 36, name: 'История' },
  { id: 27, name: 'Ужасы' },
  { id: 10402, name: 'Музыка' },
  { id: 9648, name: 'Детектив' },
  { id: 10749, name: 'Мелодрама' },
  { id: 878, name: 'Фантастика' },
  { id: 53, name: 'Триллер' },
  { id: 10752, name: 'Военный' },
  { id: 37, name: 'Вестерн' }
]

const GENRE_BY_ID = new Map(MOCK_GENRES.map((g) => [g.id, g.name]))

// Возвращает до трёх названий жанров через запятую по списку id.
export function genreNames(genreIds: number[] = []): string {
  return genreIds
    .map((id) => GENRE_BY_ID.get(id))
    .filter((name): name is string => Boolean(name))
    .slice(0, 3)
    .join(', ')
}

function movie(
  id: number,
  title: string,
  originalTitle: string,
  year: number,
  rating: number,
  votes: number,
  genreIds: number[],
  overview = ''
): CatalogItem {
  return {
    id,
    type: 'movie',
    title,
    originalTitle,
    overview,
    poster: null,
    backdrop: null,
    rating,
    votes,
    year,
    genreIds
  }
}

function series(
  id: number,
  title: string,
  originalTitle: string,
  year: number,
  rating: number,
  votes: number,
  genreIds: number[],
  overview = ''
): CatalogItem {
  return { ...movie(id, title, originalTitle, year, rating, votes, genreIds, overview), type: 'tv' }
}

// Небольшая подборка известных тайтлов для демонстрации сетки без ключа TMDB.
export const MOCK_MOVIES: CatalogItem[] = [
  movie(603, 'Матрица', 'The Matrix', 1999, 8.2, 24000, [28, 878], 'Хакер узнаёт правду о реальности.'),
  movie(157336, 'Интерстеллар', 'Interstellar', 2014, 8.4, 34000, [12, 18, 878], 'Путешествие сквозь червоточину ради спасения человечества.'),
  movie(27205, 'Начало', 'Inception', 2010, 8.4, 35000, [28, 878, 12], 'Кража идей из снов.'),
  movie(155, 'Тёмный рыцарь', 'The Dark Knight', 2008, 8.5, 32000, [28, 80, 18], 'Бэтмен против Джокера.'),
  movie(680, 'Криминальное чтиво', 'Pulp Fiction', 1994, 8.5, 27000, [80, 53], 'Переплетённые истории Лос-Анджелеса.'),
  movie(13, 'Форрест Гамп', 'Forrest Gump', 1994, 8.5, 26000, [35, 18, 10749], 'Жизнь простого человека на фоне истории США.'),
  movie(550, 'Бойцовский клуб', 'Fight Club', 1999, 8.4, 28000, [18, 53], 'Подпольный клуб и раздвоение личности.'),
  movie(19995, 'Аватар', 'Avatar', 2009, 7.6, 30000, [28, 12, 14, 878], 'Люди и на’ви на планете Пандора.'),
  movie(24428, 'Мстители', 'The Avengers', 2012, 7.7, 29000, [28, 12, 878], 'Команда супергероев спасает Землю.'),
  movie(120, 'Властелин колец: Братство Кольца', 'The Lord of the Rings: The Fellowship of the Ring', 2001, 8.4, 24000, [12, 14, 28], 'Начало пути к Роковой горе.'),
  movie(122, 'Властелин колец: Возвращение короля', 'The Lord of the Rings: The Return of the King', 2003, 8.5, 23000, [12, 14, 28], 'Финал битвы за Средиземье.'),
  movie(278, 'Побег из Шоушенка', 'The Shawshank Redemption', 1994, 8.7, 26000, [18, 80], 'История надежды и дружбы в тюрьме.'),
  movie(238, 'Крёстный отец', 'The Godfather', 1972, 8.7, 19000, [18, 80], 'Хроника мафиозной семьи Корлеоне.'),
  movie(496243, 'Паразиты', 'Parasite', 2019, 8.5, 17000, [35, 53, 18], 'Две семьи из разных миров.'),
  movie(299534, 'Мстители: Финал', 'Avengers: Endgame', 2019, 8.3, 24000, [12, 878, 28], 'Финальная битва с Таносом.'),
  movie(475557, 'Джокер', 'Joker', 2019, 8.1, 25000, [80, 53, 18], 'Происхождение культового злодея.'),
  movie(438631, 'Дюна', 'Dune', 2021, 7.8, 12000, [878, 12], 'Борьба за пустынную планету Арракис.'),
  movie(76600, 'Аватар: Путь воды', 'Avatar: The Way of Water', 2022, 7.6, 11000, [878, 12, 28], 'Семья Салли и океаны Пандоры.'),
  series(1399, 'Игра престолов', 'Game of Thrones', 2011, 8.4, 22000, [18, 14, 10759], 'Борьба за Железный трон.'),
  series(66732, 'Очень странные дела', 'Stranger Things', 2016, 8.6, 16000, [18, 14, 9648], 'Тайны маленького городка.'),
  series(1396, 'Во все тяжкие', 'Breaking Bad', 2008, 8.9, 14000, [18, 80], 'Учитель химии становится наркобароном.'),
  series(60059, 'Лучше звоните Солу', 'Better Call Saul', 2015, 8.5, 8000, [18, 80], 'История адвоката Сола Гудмана.'),
  series(94997, 'Дом Дракона', 'House of the Dragon', 2022, 8.4, 9000, [18, 14, 28], 'Расцвет и падение дома Таргариен.'),
  series(1402, 'Ходячие мертвецы', 'The Walking Dead', 2010, 8.1, 12000, [18, 27, 53], 'Выживание после зомби-апокалипсиса.')
]
