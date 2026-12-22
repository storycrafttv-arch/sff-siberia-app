
import React, { useEffect, useMemo, useState } from "react";

const API = "https://sff-siberia.ru/wp-json";
const LOGO = "https://sff-siberia.ru/wp-content/uploads/2025/09/cropped-sff_9-400x400.png";
const TZ = "Asia/Krasnoyarsk";
const MATCH_DURATION = 105 * 60 * 1000;

const MENU = [
  ["home", "Главная"],
  ["matches", "Матчи"],
  ["tables", "Таблицы"],
  ["news", "Новости"],
  ["more", "Ещё"]
];

async function getData(path) {
  const response = await fetch(`${API}${path}`);
  if (!response.ok) throw new Error(`Ошибка API: ${response.status}`);
  return response.json();
}

async function getAllPages(path, maxPages = 20) {
  const result = [];

  for (let page = 1; page <= maxPages; page++) {
    const separator = path.includes("?") ? "&" : "?";
    const data = await getData(
      `${path}${separator}per_page=100&page=${page}`
    );

    if (!Array.isArray(data)) break;
    result.push(...data);
    if (data.length < 100) break;
  }

  return result;
}

function decodeHTML(value = "") {
  const element = document.createElement("textarea");
  element.innerHTML = String(value);
  return element.value;
}

function cleanTitle(value = "") {
  return decodeHTML(value)
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function matchDate(value) {
  if (!value) return null;

  const match = String(value).match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/
  );

  if (!match) return new Date(value);

  const [, y, mo, d, h, mi, s = "0"] = match;

  return new Date(
    Date.UTC(+y, +mo - 1, +d, +h - 7, +mi, +s)
  );
}

function dateFormat(value) {
  const date = matchDate(value);
  if (!date || isNaN(date)) return "Дата уточняется";

  return date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    timeZone: TZ
  });
}

function timeFormat(value) {
  const date = matchDate(value);
  if (!date || isNaN(date)) return "";

  return date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ
  });
}

function getRawScore(event, id) {
  if (id === undefined || id === null) return null;

  const main = event.main_results?.[id];
  const regular = event.results?.[id];

  const value = main ?? regular;

  if (value === undefined || value === null || value === "") {
    return null;
  }

  if (typeof value === "object") {
    const score = value.goals ?? value.score ?? value.value;
    return score === undefined || score === null || score === ""
      ? null
      : score;
  }

  return value;
}

function getMatchStatus(event, now) {
  const ids = event.teams || [];
  const homeScore = getRawScore(event, ids[0]);
  const awayScore = getRawScore(event, ids[1]);

  // Наличие счёта у обеих команд означает завершённый матч.
  if (homeScore !== null && awayScore !== null) {
    return "Матч завершён";
  }

  const date = matchDate(event.date);
  if (!date || isNaN(date)) return "Дата уточняется";

  const start = date.getTime();

  if (now < start) return "Предстоящий";
  if (now < start + MATCH_DURATION) return "Матч идёт";

  return "Ожидаем результат";
}

function uniqueValues(items) {
  return [...new Set(items.filter(Boolean).map(String))]
    .sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
}

function initials(name = "") {
  const words = cleanTitle(name)
    .replace(/[()]/g, "")
    .split(/\s+/)
    .filter(Boolean);

  if (!words.length) return "ФК";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();

  return (words[0][0] + words[1][0]).toUpperCase();
}

function App() {
  const [page, setPage] = useState("home");

  const [events, setEvents] = useState([]);
  const [teams, setTeams] = useState([]);
  const [tables, setTables] = useState([]);
  const [news, setNews] = useState([]);
  const [media, setMedia] = useState({});
  const [seasons, setSeasons] = useState([]);
  const [leagues, setLeagues] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());

  const [search, setSearch] = useState("");
  const [matchSeason, setMatchSeason] = useState("all");
  const [matchLeague, setMatchLeague] = useState("all");
  const [matchStatus, setMatchStatus] = useState("all");
  const [matchDateFilter, setMatchDateFilter] = useState("");

  const [tableSearch, setTableSearch] = useState("");
  const [tableSeason, setTableSeason] = useState("all");
  const [tableLeague, setTableLeague] = useState("all");

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");

      try {
        const [eventData, teamData, tableData, newsData] =
          await Promise.all([
            getAllPages("/sportspress/v2/events"),
            getAllPages("/sportspress/v2/teams"),
            getAllPages("/sportspress/v2/tables"),
            getData("/wp/v2/posts?per_page=20")
          ]);

        setEvents(eventData);
        setTeams(teamData);
        setTables(tableData);
        setNews(newsData);

        // Загружаем эмблемы команд из медиабиблиотеки WordPress.
        const mediaIds = uniqueValues(
          teamData
            .map(team => team.featured_media)
            .filter(id => id && Number(id) > 0)
        );

        const mediaMap = {};

        for (let i = 0; i < mediaIds.length; i += 50) {
          const batch = mediaIds.slice(i, i + 50);

          try {
            const items = await getData(
              `/wp/v2/media?include=${batch.join(",")}&per_page=50`
            );

            items.forEach(item => {
              const sizes = item.media_details?.sizes || {};
              mediaMap[item.id] =
                sizes.thumbnail?.source_url ||
                sizes.medium?.source_url ||
                item.source_url;
            });
          } catch {
            // Отсутствие отдельных изображений не ломает приложение.
          }
        }

        setMedia(mediaMap);

        const [seasonData, leagueData] = await Promise.all([
          getData("/sportspress/v2/seasons?per_page=100").catch(() => []),
          getData("/sportspress/v2/leagues?per_page=100").catch(() => [])
        ]);

        setSeasons(seasonData);
        setLeagues(leagueData);

      } catch (e) {
        console.error(e);
        setError(
          "Не удалось загрузить данные с сайта СФФ «Сибирь». Проверьте подключение и попробуйте ещё раз."
        );
      } finally {
        setLoading(false);
      }
    }

    load();
  }, []);

  const teamMap = useMemo(
    () => Object.fromEntries(teams.map(team => [team.id, team])),
    [teams]
  );

  const seasonMap = useMemo(
    () => Object.fromEntries(
      seasons.map(item => [
        item.id,
        cleanTitle(item.name || item.title?.rendered)
      ])
    ),
    [seasons]
  );

  const leagueMap = useMemo(
    () => Object.fromEntries(
      leagues.map(item => [
        item.id,
        cleanTitle(item.name || item.title?.rendered)
      ])
    ),
    [leagues]
  );

  function getTeamName(id) {
    return cleanTitle(teamMap[id]?.title?.rendered) ||
      `Команда ${id ?? ""}`;
  }

  function getTeamLogo(id) {
    const mediaId = teamMap[id]?.featured_media;
    return media[mediaId] || "";
  }

  function getSeasonIds(item) {
    return (item.seasons || []).map(String);
  }

  function getLeagueIds(item) {
    return (item.leagues || []).map(String);
  }

  function getSeasonName(id) {
    return seasonMap[id] || `Сезон ${id}`;
  }

  function getLeagueName(id) {
    return leagueMap[id] || `Турнир ${id}`;
  }

  function eventStatus(event) {
    return getMatchStatus(event, now);
  }

  function Team({ id }) {
    const name = getTeamName(id);
    const logo = getTeamLogo(id);

    return (
      <div className="team-with-logo">
        {logo ? (
          <img
            className="team-crest"
            src={logo}
            alt={name}
            loading="lazy"
            onError={e => {
              e.currentTarget.style.display = "none";
              e.currentTarget.nextSibling.style.display = "grid";
            }}
          />
        ) : null}

        <div
          className="team-crest-placeholder"
          style={{ display: logo ? "none" : "grid" }}
        >
          {initials(name)}
        </div>

        <span className="team-name">{name}</span>
      </div>
    );
  }

  function MatchCard({ event }) {
    const ids = event.teams || [];
    const home = ids[0];
    const away = ids[1];

    const homeScore = getRawScore(event, home);
    const awayScore = getRawScore(event, away);

    const hasScore = homeScore !== null && awayScore !== null;
    const status = eventStatus(event);
    const isLive = status === "Матч идёт";

    const leagueNames = getLeagueIds(event).map(getLeagueName);
    const seasonNames = getSeasonIds(event).map(getSeasonName);

    return (
      <article className="match-card">
        <div className="match-meta">
          <span>
            {dateFormat(event.date)} · {timeFormat(event.date)}
          </span>

          <span className={`status ${isLive ? "live" : ""}`}>
            {isLive ? "● Матч идёт" : status}
          </span>
        </div>

        <div className="match-teams">
          <Team id={home} />

          <div className="score">
            {hasScore
              ? `${homeScore} : ${awayScore}`
              : "— : —"}
          </div>

          <Team id={away} />
        </div>

        <div className="match-competition">
          {cleanTitle(event.title?.rendered) || "Матч"}
          {leagueNames.length > 0 &&
            <span> · {leagueNames.join(", ")}</span>}
          {seasonNames.length > 0 &&
            <span> · {seasonNames.join(", ")}</span>}
        </div>

        {isLive && (
          <a
            className="match-link live-link"
            href={event.link}
            target="_blank"
            rel="noreferrer"
          >
            <span>Смотреть матч / трансляция ↗</span>
          </a>
        )}

        {!isLive && (
          <a
            className="match-link"
            href={event.link}
            target="_blank"
            rel="noreferrer"
          >
            Подробнее о матче ↗
          </a>
        )}
      </article>
    );
  }

  function SectionTitle({ title, action, onClick }) {
    return (
      <div className="section-title">
        <h2>{title}</h2>
        {action && (
          <button onClick={onClick}>{action} →</button>
        )}
      </div>
    );
  }

  function Empty({ text }) {
    return <div className="empty">{text}</div>;
  }

  function NewsCard({ post }) {
    return (
      <a
        className="news-card"
        href={post.link}
        target="_blank"
        rel="noreferrer"
      >
        <div className="news-date">{dateFormat(post.date)}</div>
        <h3>{cleanTitle(post.title?.rendered)}</h3>
        <span>Читать новость →</span>
      </a>
    );
  }

  const eventSeasons = uniqueValues(
    events.flatMap(getSeasonIds)
  );

  const eventLeagues = uniqueValues(
    events.flatMap(getLeagueIds)
  );

  const visibleEvents = useMemo(() => {
    let list = [...events];

    if (matchSeason !== "all") {
      list = list.filter(event =>
        getSeasonIds(event).includes(matchSeason)
      );
    }

    if (matchLeague !== "all") {
      list = list.filter(event =>
        getLeagueIds(event).includes(matchLeague)
      );
    }

    if (matchStatus !== "all") {
      list = list.filter(event =>
        eventStatus(event) === matchStatus
      );
    }

    if (matchDateFilter) {
      list = list.filter(event => {
        const date = matchDate(event.date);
        if (!date || isNaN(date)) return false;

        const localDate = date.toLocaleDateString("en-CA", {
          timeZone: TZ
        });

        return localDate === matchDateFilter;
      });
    }

    if (search.trim()) {
      const query = search.toLowerCase().trim();

      list = list.filter(event => {
        const names = (event.teams || [])
          .map(getTeamName)
          .join(" ");

        const title = cleanTitle(event.title?.rendered);

        return `${title} ${names}`
          .toLowerCase()
          .includes(query);
      });
    }

    return list.sort((a, b) => {
      const aDate = matchDate(a.date)?.getTime() || 0;
      const bDate = matchDate(b.date)?.getTime() || 0;

      const aLive = eventStatus(a) === "Матч идёт";
      const bLive = eventStatus(b) === "Матч идёт";

      if (aLive !== bLive) return aLive ? -1 : 1;

      if (matchStatus === "Предстоящий") {
        return aDate - bDate;
      }

      return bDate - aDate;
    });
  }, [
    events,
    matchSeason,
    matchLeague,
    matchStatus,
    matchDateFilter,
    search,
    now,
    teamMap,
    seasonMap,
    leagueMap
  ]);

  const visibleTables = useMemo(() => {
    return tables.filter(table => {
      const title = cleanTitle(table.title?.rendered);
      const query = tableSearch.toLowerCase().trim();

      if (query && !title.toLowerCase().includes(query)) {
        return false;
      }

      if (
        tableSeason !== "all" &&
        !getSeasonIds(table).includes(tableSeason)
      ) {
        return false;
      }

      if (
        tableLeague !== "all" &&
        !getLeagueIds(table).includes(tableLeague)
      ) {
        return false;
      }

      return true;
    });
  }, [tables, tableSearch, tableSeason, tableLeague]);

  function HomePage() {
    const live = events.filter(
      event => eventStatus(event) === "Матч идёт"
    );

    const upcoming = events
      .filter(event => eventStatus(event) === "Предстоящий")
      .sort((a, b) =>
        matchDate(a.date) - matchDate(b.date)
      )
      .slice(0, 5);

    return (
      <>
        <section className="welcome">
          <div>
            <div className="eyebrow">ФУТБОЛЬНАЯ СИБИРЬ</div>
            <h1>Всё о футболе в Сибири в одном месте</h1>
            <p>
              Матчи, турниры, результаты и новости
              СФФ «Сибирь».
            </p>
            <button onClick={() => setPage("matches")}>
              Все матчи →
            </button>
          </div>

          <img src={LOGO} alt="СФФ Сибирь" />
        </section>

        {live.length > 0 && (
          <>
            <SectionTitle title="Матчи сейчас" />
            {live.map(event => (
              <MatchCard key={event.id} event={event} />
            ))}
          </>
        )}

        <SectionTitle
          title="Ближайшие матчи"
          action="Все матчи"
          onClick={() => setPage("matches")}
        />

        {upcoming.length ? (
          upcoming.map(event => (
            <MatchCard key={event.id} event={event} />
          ))
        ) : (
          <Empty text="Ближайших матчей пока нет" />
        )}

        <SectionTitle
          title="Турнирные таблицы"
          action="Все таблицы"
          onClick={() => setPage("tables")}
        />

        {tables.slice(0, 3).map(table => (
          <a
            className="more-link"
            href="#tables"
            key={table.id}
            onClick={e => {
              e.preventDefault();
              setPage("tables");
              setTableSearch(cleanTitle(table.title?.rendered));
            }}
          >
            {cleanTitle(table.title?.rendered)} →
          </a>
        ))}

        <SectionTitle
          title="Последние новости"
          action="Все новости"
          onClick={() => setPage("news")}
        />

        {news.slice(0, 3).map(post => (
          <NewsCard key={post.id} post={post} />
        ))}
      </>
    );
  }

  function MatchesPage() {
    return (
      <>
        <h1 className="page-heading">Матчи</h1>

        <input
          className="search"
          placeholder="Поиск команды или матча"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        <div className="filter-panel">
          <label>Статус матча</label>
          <select
            value={matchStatus}
            onChange={e => setMatchStatus(e.target.value)}
          >
            <option value="all">Все матчи</option>
            <option value="Матч идёт">Матчи сейчас</option>
            <option value="Предстоящий">Предстоящие</option>
            <option value="Матч завершён">Завершённые</option>
            <option value="Ожидаем результат">Ожидаем результат</option>
          </select>

          <label>Сезон</label>
          <select
            value={matchSeason}
            onChange={e => setMatchSeason(e.target.value)}
          >
            <option value="all">Все сезоны</option>
            {eventSeasons.map(id => (
              <option key={id} value={id}>
                {getSeasonName(id)}
              </option>
            ))}
          </select>

          <label>Турнир</label>
          <select
            value={matchLeague}
            onChange={e => setMatchLeague(e.target.value)}
          >
            <option value="all">Все турниры</option>
            {eventLeagues.map(id => (
              <option key={id} value={id}>
                {getLeagueName(id)}
              </option>
            ))}
          </select>

          <label>Дата матча</label>
          <input
            type="date"
            value={matchDateFilter}
            onChange={e => setMatchDateFilter(e.target.value)}
          />

          <button
            className="reset-filters"
            onClick={() => {
              setSearch("");
              setMatchSeason("all");
              setMatchLeague("all");
              setMatchStatus("all");
              setMatchDateFilter("");
            }}
          >
            Сбросить фильтры
          </button>
        </div>

        <div className="results-count">
          Найдено матчей: {visibleEvents.length}
        </div>

        {visibleEvents.length ? (
          visibleEvents.map(event => (
            <MatchCard key={event.id} event={event} />
          ))
        ) : (
          <Empty text="Матчи не найдены. Измените параметры фильтра." />
        )}
      </>
    );
  }

  function TablesPage() {
    const tableSeasons = uniqueValues(
      tables.flatMap(getSeasonIds)
    );

    const tableLeagues = uniqueValues(
      tables.flatMap(getLeagueIds)
    );

    return (
      <>
        <h1 className="page-heading">Турнирные таблицы</h1>

        <input
          className="search"
          placeholder="Поиск по названию таблицы"
          value={tableSearch}
          onChange={e => setTableSearch(e.target.value)}
        />

        <div className="filter-panel">
          <label>Сезон</label>
          <select
            value={tableSeason}
            onChange={e => setTableSeason(e.target.value)}
          >
            <option value="all">Все сезоны</option>
            {tableSeasons.map(id => (
              <option key={id} value={id}>
                {getSeasonName(id)}
              </option>
            ))}
          </select>

          <label>Турнир</label>
          <select
            value={tableLeague}
            onChange={e => setTableLeague(e.target.value)}
          >
            <option value="all">Все турниры</option>
            {tableLeagues.map(id => (
              <option key={id} value={id}>
                {getLeagueName(id)}
              </option>
            ))}
          </select>

          <button
            className="reset-filters"
            onClick={() => {
              setTableSearch("");
              setTableSeason("all");
              setTableLeague("all");
            }}
          >
            Сбросить фильтры
          </button>
        </div>

        <div className="results-count">
          Найдено таблиц: {visibleTables.length}
        </div>

        {visibleTables.map(table => {
          const rows = Object.entries(table.data || {})
            .filter(([key, row]) =>
              key !== "0" &&
              row &&
              typeof row === "object"
            )
            .sort((a, b) =>
              Number(a[1].pos || 999) -
              Number(b[1].pos || 999)
            );

          return (
            <section className="table-card" key={table.id}>
              <h3>{cleanTitle(table.title?.rendered)}</h3>

              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Поз.</th>
                      <th>Команда</th>
                      <th>И</th>
                      <th>В</th>
                      <th>Н</th>
                      <th>П</th>
                      <th>Мячи</th>
                      <th>О</th>
                    </tr>
                  </thead>

                  <tbody>
                    {rows.map(([id, row]) => (
                      <tr key={id}>
                        <td>{row.pos}</td>
                        <td>
                          {cleanTitle(row.name) ||
                            getTeamName(Number(id))}
                        </td>
                        <td>{row.p}</td>
                        <td>{row.two}</td>
                        <td>{row.d}</td>
                        <td>{row.l}</td>
                        <td>{row.f}:{row.a}</td>
                        <td><b>{row.pts}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}

        {!visibleTables.length && (
          <Empty text="Таблицы не найдены" />
        )}
      </>
    );
  }

  function NewsPage() {
    return (
      <>
        <h1 className="page-heading">Новости</h1>
        {news.map(post => (
          <NewsCard key={post.id} post={post} />
        ))}
      </>
    );
  }

  function MorePage() {
    return (
      <>
        <h1 className="page-heading">Ещё</h1>

        <a
          className="more-link"
          href="https://sff-siberia.ru/"
          target="_blank"
          rel="noreferrer"
        >
          Официальный сайт СФФ «Сибирь» ↗
        </a>

        <a
          className="more-link"
          href="https://live.vkvideo.ru/channel33566207"
          target="_blank"
          rel="noreferrer"
        >
          Общий канал трансляций ↗
        </a>

        <a
          className="more-link"
          href="https://vk.com/sffsiberia"
          target="_blank"
          rel="noreferrer"
        >
          ВКонтакте ↗
        </a>
      </>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <img src={LOGO} alt="" />
          <div>
            <b>СФФ «Сибирь»</b>
            <small>Футбольное приложение</small>
          </div>
        </div>

        <a
          href="https://sff-siberia.ru/"
          aria-label="Официальный сайт"
        >
          ↗
        </a>
      </header>

      <main>
        {loading ? (
          <div className="loading">
            Загружаем данные СФФ «Сибирь»…
          </div>
        ) : error ? (
          <div className="error">
            {error}
            <button onClick={() => location.reload()}>
              Повторить
            </button>
          </div>
        ) : (
          <>
            {page === "home" && <HomePage />}
            {page === "matches" && <MatchesPage />}
            {page === "tables" && <TablesPage />}
            {page === "news" && <NewsPage />}
            {page === "more" && <MorePage />}
          </>
        )}
      </main>

      <nav className="bottom-nav">
        {MENU.map(([id, label]) => (
          <button
            key={id}
            className={page === id ? "selected" : ""}
            onClick={() => {
              setPage(id);
              setSearch("");
              setTableSearch("");
            }}
          >
            <span className="nav-dot">
              {id === "home" ? "⌂" :
                id === "matches" ? "⚽" :
                id === "tables" ? "🏆" :
                id === "news" ? "▤" : "☰"}
            </span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

export default App;
