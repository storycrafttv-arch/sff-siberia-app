
import React, { useEffect, useMemo, useState } from "react";

const API = "https://sff-siberia.ru/wp-json";
const LOGO =
  "https://sff-siberia.ru/wp-content/uploads/2025/09/cropped-sff_9-400x400.png";

const MAX_URL = "https://max.ru/moosffsibir";
const VK_URL = "https://vk.com/sffsiberia";
const SITE_URL = "https://sff-siberia.ru/";
const VIDEO_CHANNEL = "https://live.vkvideo.ru/channel33566207";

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
  if (!response.ok) throw new Error("Ошибка загрузки");
  return response.json();
}

function decodeHTML(value = "") {
  const element = document.createElement("textarea");
  element.innerHTML = value;
  return element.value;
}

function cleanTitle(value = "") {
  return decodeHTML(value)
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function parseMatchDate(value) {
  if (!value) return null;

  const date = String(value);
  const hasTimezone = /Z$|[+-]\d{2}:\d{2}$/.test(date);

  return new Date(hasTimezone ? date : `${date}+07:00`);
}

function dateFormat(value) {
  const date = parseMatchDate(value);
  if (!date || isNaN(date.getTime())) return "Дата уточняется";

  return date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    timeZone: TZ
  });
}

function timeFormat(value) {
  const date = parseMatchDate(value);
  if (!date || isNaN(date.getTime())) return "";

  return date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ
  });
}

function getTeamIds(event) {
  if (Array.isArray(event.teams)) return event.teams;

  if (event.teams && typeof event.teams === "object") {
    return Object.values(event.teams);
  }

  return [];
}

function getRawScore(event, id) {
  const result =
    event.main_results?.[id] ??
    event.results?.[id];

  if (result === undefined || result === null || result === "") {
    return null;
  }

  if (typeof result === "object") {
    const score = result.goals ?? result.score ?? result.value;
    return score === undefined || score === "" ? null : score;
  }

  return result;
}

function getMatchStatus(event) {
  const ids = getTeamIds(event);
  const start = parseMatchDate(event.date);

  const homeScore = getRawScore(event, ids[0]);
  const awayScore = getRawScore(event, ids[1]);

  if (homeScore !== null && awayScore !== null) {
    return "finished";
  }

  if (!start || isNaN(start.getTime())) {
    return "upcoming";
  }

  const difference = Date.now() - start.getTime();

  if (difference < 0) return "upcoming";
  if (difference < MATCH_DURATION) return "live";

  return "waiting";
}

function App() {
  const [page, setPage] = useState("home");

  const [events, setEvents] = useState([]);
  const [teams, setTeams] = useState([]);
  const [tables, setTables] = useState([]);
  const [news, setNews] = useState([]);

  const [eventsLoading, setEventsLoading] = useState(true);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [newsLoading, setNewsLoading] = useState(true);

  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    getData("/sportspress/v2/events?per_page=100")
      .then(data => setEvents(Array.isArray(data) ? data : []))
      .catch(() => setError("Не удалось загрузить матчи."))
      .finally(() => setEventsLoading(false));

    getData("/sportspress/v2/teams?per_page=100")
      .then(data => setTeams(Array.isArray(data) ? data : []))
      .catch(() => {});

    getData("/sportspress/v2/tables?per_page=100")
      .then(data => setTables(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setTablesLoading(false));

    getData("/wp/v2/posts?per_page=10")
      .then(data => setNews(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setNewsLoading(false));
  }, []);

  const teamMap = useMemo(
    () => Object.fromEntries(teams.map(team => [team.id, team])),
    [teams]
  );

  function getTeamName(id) {
    return cleanTitle(teamMap[id]?.title?.rendered) || `Команда ${id}`;
  }

  function getScore(event, id) {
    const score = getRawScore(event, id);
    return score === null ? "—" : score;
  }

  const sortedEvents = useMemo(() => {
    return [...events].sort((a, b) => {
      const dateA = parseMatchDate(a.date)?.getTime() || 0;
      const dateB = parseMatchDate(b.date)?.getTime() || 0;
      return dateB - dateA;
    });
  }, [events]);

  const visibleEvents = useMemo(() => {
    let list = [...sortedEvents];

    if (filter === "upcoming") {
      list = list.filter(event => {
        const status = getMatchStatus(event);
        return status === "upcoming" || status === "live";
      });

      list.sort((a, b) => {
        return (
          (parseMatchDate(a.date)?.getTime() || 0) -
          (parseMatchDate(b.date)?.getTime() || 0)
        );
      });
    }

    if (filter === "finished") {
      list = list.filter(event => getMatchStatus(event) === "finished");
    }

    if (search.trim()) {
      const query = search.trim().toLowerCase();

      list = list.filter(event => {
        const names = getTeamIds(event)
          .map(id => getTeamName(id))
          .join(" ");

        const title = cleanTitle(event.title?.rendered);

        return `${title} ${names}`.toLowerCase().includes(query);
      });
    }

    return list;
  }, [sortedEvents, filter, search, teamMap]);

  function MatchCard({ event }) {
    const ids = getTeamIds(event);
    const home = ids[0];
    const away = ids[1];

    const status = getMatchStatus(event);

    const statusLabels = {
      upcoming: "Предстоящий",
      live: "Матч идёт",
      finished: "Матч завершён",
      waiting: "Ожидаем результат"
    };

    return (
      <article className="match-card">
        <div className="match-meta">
          <span>
            {dateFormat(event.date)} · {timeFormat(event.date)}
          </span>

          <span className={`status ${status === "live" ? "live" : ""}`}>
            {statusLabels[status]}
          </span>
        </div>

        <div className="match-teams">
          <div className="team-name">{getTeamName(home)}</div>

          <div className="score">
            {getScore(event, home)} : {getScore(event, away)}
          </div>

          <div className="team-name">{getTeamName(away)}</div>
        </div>

        <div className="match-competition">
          {cleanTitle(event.title?.rendered) || "Матч"}
        </div>

        <a
          className="match-link"
          href={event.link}
          target="_blank"
          rel="noreferrer"
        >
          Страница матча <span>↗</span>
        </a>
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

  function HomePage() {
    const relevantEvents = [...events]
      .filter(event => {
        const status = getMatchStatus(event);
        return status === "live" || status === "upcoming";
      })
      .sort((a, b) => {
        const statusA = getMatchStatus(a);
        const statusB = getMatchStatus(b);

        if (statusA === "live" && statusB !== "live") return -1;
        if (statusB === "live" && statusA !== "live") return 1;

        return (
          (parseMatchDate(a.date)?.getTime() || 0) -
          (parseMatchDate(b.date)?.getTime() || 0)
        );
      })
      .slice(0, 5);

    return (
      <>
        <section className="welcome">
          <div>
            <div className="eyebrow">ФУТБОЛЬНАЯ СИБИРЬ</div>
            <h1>Всё о футболе в Сибири в одном месте</h1>
            <p>Матчи, турниры, результаты и новости СФФ «Сибирь».</p>
            <button onClick={() => setPage("matches")}>
              Все матчи <span>→</span>
            </button>
          </div>

          <img src={LOGO} alt="СФФ Сибирь" />
        </section>

        <SectionTitle
          title="Матчи дня"
          action="Все матчи"
          onClick={() => setPage("matches")}
        />

        {eventsLoading ? (
          <Empty text="Загружаем матчи…" />
        ) : relevantEvents.length ? (
          relevantEvents.map(event => (
            <MatchCard key={event.id} event={event} />
          ))
        ) : (
          <Empty text="Актуальных матчей пока нет" />
        )}

        <SectionTitle
          title="Последние новости"
          action="Все новости"
          onClick={() => setPage("news")}
        />

        {newsLoading ? (
          <Empty text="Загружаем новости…" />
        ) : (
          news.slice(0, 3).map(post => (
            <NewsCard key={post.id} post={post} />
          ))
        )}
      </>
    );
  }

  function MatchesPage() {
    return (
      <>
        <h1 className="page-heading">Матчи</h1>

        <input
          className="search"
          placeholder="Найти команду или матч"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        <div className="filters">
          {[
            ["all", "Все"],
            ["upcoming", "Предстоящие"],
            ["finished", "Завершённые"]
          ].map(([value, label]) => (
            <button
              key={value}
              className={filter === value ? "active" : ""}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>

        {eventsLoading ? (
          <Empty text="Загружаем матчи…" />
        ) : error ? (
          <Empty text={error} />
        ) : visibleEvents.length ? (
          visibleEvents.map(event => (
            <MatchCard key={event.id} event={event} />
          ))
        ) : (
          <Empty text="Матчи не найдены" />
        )}
      </>
    );
  }

  function TablesPage() {
    const filtered = tables.filter(table => {
      const title = cleanTitle(table.title?.rendered);
      return (
        title &&
        title.toLowerCase().includes(search.trim().toLowerCase())
      );
    });

    return (
      <>
        <h1 className="page-heading">Турниры</h1>

        <input
          className="search"
          placeholder="Найти турнир"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        {tablesLoading ? (
          <Empty text="Загружаем таблицы…" />
        ) : (
          <>
            {filtered.map(table => {
              const rows = Object.entries(table.data || {})
                .filter(([key, row]) =>
                  key !== "0" &&
                  row &&
                  typeof row === "object"
                )
                .sort(
                  (a, b) =>
                    Number(a[1].pos || 999) -
                    Number(b[1].pos || 999)
                );

              if (!rows.length) return null;

              return (
                <section className="table-card" key={table.id}>
                  <h3>{cleanTitle(table.title.rendered)}</h3>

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

            {!filtered.length && (
              <Empty text="Турниры не найдены" />
            )}
          </>
        )}
      </>
    );
  }

  function NewsPage() {
    return (
      <>
        <h1 className="page-heading">Новости</h1>

        {newsLoading ? (
          <Empty text="Загружаем новости…" />
        ) : news.length ? (
          news.map(post => (
            <NewsCard key={post.id} post={post} />
          ))
        ) : (
          <Empty text="Новостей пока нет" />
        )}
      </>
    );
  }

  function MorePage() {
    return (
      <>
        <h1 className="page-heading">Ещё</h1>

        <a
          className="more-link"
          href={SITE_URL}
          target="_blank"
          rel="noreferrer"
        >
          Официальный сайт СФФ «Сибирь» ↗
        </a>

        <a
          className="more-link"
          href={VK_URL}
          target="_blank"
          rel="noreferrer"
        >
          ВКонтакте ↗
        </a>

        <a
          className="more-link"
          href={MAX_URL}
          target="_blank"
          rel="noreferrer"
        >
          MAX ↗
        </a>

        <a
          className="more-link"
          href={VIDEO_CHANNEL}
          target="_blank"
          rel="noreferrer"
        >
          Трансляции ↗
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

        <a href={SITE_URL} aria-label="Официальный сайт">↗</a>
      </header>

      <main>
        {page === "home" && <HomePage />}
        {page === "matches" && <MatchesPage />}
        {page === "tables" && <TablesPage />}
        {page === "news" && <NewsPage />}
        {page === "more" && <MorePage />}
      </main>

      <nav className="bottom-nav">
        {MENU.map(([id, label]) => (
          <button
            key={id}
            className={page === id ? "selected" : ""}
            onClick={() => {
              setPage(id);
              setSearch("");
              setFilter("all");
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
