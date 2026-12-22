
import React, { useEffect, useMemo, useState } from "react";

const API = "https://sff-siberia.ru/wp-json";
const LOGO = "https://sff-siberia.ru/wp-content/uploads/2025/09/cropped-sff_9-400x400.png";

const MENU = [
  ["home", "Главная"],
  ["matches", "Матчи"],
  ["tables", "Таблицы"],
  ["news", "Новости"],
  ["more", "Ещё"]
];

async function getData(path) {
  const response = await fetch(`${API}${path}`);
  if (!response.ok) throw new Error("Ошибка загрузки данных");
  return response.json();
}

function dateFormat(value) {
  if (!value) return "Дата уточняется";
  return new Date(value).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long"
  });
}

function timeFormat(value) {
  if (!value) return "";
  return new Date(value).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Krasnoyarsk"
  });
}

function App() {
  const [page, setPage] = useState("home");
  const [events, setEvents] = useState([]);
  const [teams, setTeams] = useState([]);
  const [tables, setTables] = useState([]);
  const [news, setNews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");
      try {
        const [eventData, teamData, tableData, newsData] = await Promise.all([
          getData("/sportspress/v2/events?per_page=100"),
          getData("/sportspress/v2/teams?per_page=100"),
          getData("/sportspress/v2/tables?per_page=100"),
          getData("/wp/v2/posts?per_page=10")
        ]);
        setEvents(eventData);
        setTeams(teamData);
        setTables(tableData);
        setNews(newsData);
      } catch (e) {
        setError("Не удалось загрузить данные. Попробуйте обновить страницу.");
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

  const sortedEvents = useMemo(() => {
    return [...events].sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [events]);

  const visibleEvents = useMemo(() => {
    let list = [...sortedEvents];
    if (filter === "upcoming") {
      list = list.filter(event => new Date(event.date) >= new Date());
      list.sort((a, b) => new Date(a.date) - new Date(b.date));
    }
    if (filter === "finished") {
      list = list.filter(event =>
        /окончен|завершен|результат/i.test(event.status || "")
      );
    }
    if (search.trim()) {
      list = list.filter(event => {
        const names = (event.teams || [])
          .map(id => teamMap[id]?.title?.rendered || "")
          .join(" ");
        return `${event.title?.rendered || ""} ${names}`
          .toLowerCase()
          .includes(search.toLowerCase());
      });
    }
    return list;
  }, [sortedEvents, filter, search, teamMap]);

  function getTeamName(id) {
    return teamMap[id]?.title?.rendered || `Команда ${id}`;
  }

  function getScore(event, id) {
    const result = event.main_results?.[id] ?? event.results?.[id];
    if (result === undefined || result === null || result === "") return "—";
    if (typeof result === "object") {
      return result.goals ?? result.score ?? "—";
    }
    return result;
  }

  function eventStatus(event) {
    const status = String(event.status || "");
    if (/publish|окончен|завершен|результат/i.test(status)) return "Завершён";
    if (/live|идёт|прямой/i.test(status)) return "Идёт";
    return "Запланирован";
  }

  function MatchCard({ event }) {
    const ids = event.teams || [];
    const home = ids[0];
    const away = ids[1];
    const status = eventStatus(event);

    return (
      <article className="match-card">
        <div className="match-meta">
          <span>{dateFormat(event.date)} · {timeFormat(event.date)}</span>
          <span className={`status ${status === "Идёт" ? "live" : ""}`}>
            {status}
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
          {event.title?.rendered || "Матч"}
        </div>
        <a className="match-link" href={event.link} target="_blank" rel="noreferrer">
          Подробнее о матче <span>↗</span>
        </a>
      </article>
    );
  }

  function HomePage() {
    const upcoming = [...events]
      .filter(event => new Date(event.date) >= new Date())
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .slice(0, 5);

    return (
      <>
        <section className="welcome">
          <div>
            <div className="eyebrow">ФУТБОЛЬНАЯ СИБИРЬ</div>
            <h1>Всё о футболе<br />в одном месте</h1>
            <p>Матчи, турниры, результаты и новости СФФ «Сибирь».</p>
            <button onClick={() => setPage("matches")}>Все матчи <span>→</span></button>
          </div>
          <img src={LOGO} alt="СФФ Сибирь" />
        </section>
        <SectionTitle title="Ближайшие матчи" action="Все матчи" onClick={() => setPage("matches")} />
        {upcoming.length ? upcoming.map(event => <MatchCard key={event.id} event={event} />) :
          <Empty text="Ближайших матчей пока нет" />}
        <SectionTitle title="Последние новости" action="Все новости" onClick={() => setPage("news")} />
        {news.slice(0, 3).map(post => <NewsCard key={post.id} post={post} />)}
      </>
    );
  }

  function SectionTitle({ title, action, onClick }) {
    return (
      <div className="section-title">
        <h2>{title}</h2>
        {action && <button onClick={onClick}>{action} →</button>}
      </div>
    );
  }

  function Empty({ text }) {
    return <div className="empty">{text}</div>;
  }

  function NewsCard({ post }) {
    return (
      <a className="news-card" href={post.link} target="_blank" rel="noreferrer">
        <div className="news-date">{dateFormat(post.date)}</div>
        <h3 dangerouslySetInnerHTML={{ __html: post.title?.rendered || "" }} />
        <span>Читать новость →</span>
      </a>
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
        <div className="filters">
          {[
            ["all", "Все"],
            ["upcoming", "Ближайшие"],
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
        {visibleEvents.length ? visibleEvents.map(event =>
          <MatchCard key={event.id} event={event} />
        ) : <Empty text="Матчи не найдены" />}
      </>
    );
  }

  function TablesPage() {
    const filtered = tables.filter(table =>
      (table.title?.rendered || "").toLowerCase().includes(search.toLowerCase())
    );

    return (
      <>
        <h1 className="page-heading">Турнирные таблицы</h1>
        <input className="search" placeholder="Поиск турнира" value={search}
          onChange={e => setSearch(e.target.value)} />
        {filtered.map(table => {
          const rows = Object.entries(table.data || {})
            .filter(([key, row]) => key !== "0" && row && typeof row === "object")
            .sort((a, b) => Number(a[1].pos || 999) - Number(b[1].pos || 999));

          return (
            <section className="table-card" key={table.id}>
              <h3>{table.title?.rendered}</h3>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Поз.</th><th>Команда</th><th>И</th><th>В</th>
                      <th>Н</th><th>П</th><th>Мячи</th><th>О</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([id, row]) => (
                      <tr key={id}>
                        <td>{row.pos}</td>
                        <td>{row.name || getTeamName(Number(id))}</td>
                        <td>{row.p}</td><td>{row.two}</td><td>{row.d}</td>
                        <td>{row.l}</td><td>{row.f}:{row.a}</td>
                        <td><b>{row.pts}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
        {!filtered.length && <Empty text="Таблицы не найдены" />}
      </>
    );
  }

  function NewsPage() {
    return (
      <>
        <h1 className="page-heading">Новости</h1>
        {news.map(post => <NewsCard key={post.id} post={post} />)}
      </>
    );
  }

  function MorePage() {
    return (
      <>
        <h1 className="page-heading">Ещё</h1>
        <a className="more-link" href="https://sff-siberia.ru/" target="_blank" rel="noreferrer">Официальный сайт СФФ «Сибирь» ↗</a>
        <a className="more-link" href="https://live.vkvideo.ru/channel33566207" target="_blank" rel="noreferrer">Трансляции ↗</a>
        <a className="more-link" href="https://vk.com/sffsiberia" target="_blank" rel="noreferrer">ВКонтакте ↗</a>
      </>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <img src={LOGO} alt="" />
          <div><b>СФФ «Сибирь»</b><small>Футбольное приложение</small></div>
        </div>
        <a href="https://sff-siberia.ru/" aria-label="Официальный сайт">↗</a>
      </header>

      <main>
        {loading ? <div className="loading">Загружаем данные СФФ «Сибирь»…</div> :
          error ? <div className="error">{error} <button onClick={() => location.reload()}>Повторить</button></div> :
          <>
            {page === "home" && <HomePage />}
            {page === "matches" && <MatchesPage />}
            {page === "tables" && <TablesPage />}
            {page === "news" && <NewsPage />}
            {page === "more" && <MorePage />}
          </>
        }
      </main>

      <nav className="bottom-nav">
        {MENU.map(([id, label]) => (
          <button key={id} className={page === id ? "selected" : ""}
            onClick={() => { setPage(id); setSearch(""); }}>
            <span className="nav-dot">{id === "home" ? "⌂" : id === "matches" ? "⚽" : id === "tables" ? "🏆" : id === "news" ? "▤" : "☰"}</span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

export default App;
