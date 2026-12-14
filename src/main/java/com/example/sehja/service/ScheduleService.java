package com.example.sehja.service;

import com.example.sehja.model.Race;
import com.example.sehja.model.RaceResult;
import com.example.sehja.model.ScheduledRace;
import com.example.sehja.repository.RaceRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.IntStream;

@Service
public class ScheduleService {

    /** Season whose full results live in the database. */
    public static final int CURRENT_YEAR = 2026;
    /** Latest season with a published calendar. */
    public static final int LATEST_YEAR = 2027;

    private final RaceRepository raceRepo;
    private final HistoricalStandingsService historical;

    public ScheduleService(RaceRepository raceRepo, HistoricalStandingsService historical) {
        this.raceRepo = raceRepo;
        this.historical = historical;
    }

    public List<Integer> years() {
        return IntStream.rangeClosed(1950, LATEST_YEAR).boxed().sorted((a, b) -> b - a).toList();
    }

    /** The season fans care about right now: the current one until its last race is run, then the next. */
    public int defaultYear() {
        LocalDate today = LocalDate.now();
        boolean currentStillRunning = raceRepo.findAll().stream()
            .anyMatch(r -> r.getDate() != null && !r.getDate().isBefore(today));
        return currentStillRunning ? CURRENT_YEAR : LATEST_YEAR;
    }

    public List<ScheduledRace> forYear(int year) {
        if (year == CURRENT_YEAR) return fromDatabase();
        if (year == 2027) return SCHEDULE_2027;
        return historical.schedule(year);
    }

    private List<ScheduledRace> fromDatabase() {
        List<ScheduledRace> out = new ArrayList<>();
        for (Race r : raceRepo.findAllByOrderByDateAsc()) {
            RaceResult win = r.getResults().stream()
                .filter(x -> x.getPosition() != null && x.getPosition() == 1)
                .findFirst().orElse(null);
            out.add(new ScheduledRace(r.getId(), r.getRound() == null ? 0 : r.getRound(), r.getName(),
                r.getCircuit(), r.getCountry(), r.getDate(),
                win == null ? null : win.getDriverName(), win == null ? null : win.getTeam(),
                "/race/" + r.getId(), null));
        }
        return out;
    }

    /** Race page data for a season outside the database (2026 races use their own /race/{id} page). */
    public Optional<Race> raceDetail(int year, int round) {
        if (year == 2027) {
            return SCHEDULE_2027.stream().filter(s -> s.round() == round).findFirst().map(s -> {
                Race race = new Race(s.name(), s.circuit(), s.date(), s.country());
                race.setRound(s.round());
                historical.applyCircuitInfo(race, s.circuitId(), WIKI_2027.get(s.circuitId()), true);
                return race;
            });
        }
        return historical.raceDetail(year, round);
    }

    /** The database id of a 2026 round, so /race/2026/{round} can redirect to the seeded page. */
    public Optional<Long> currentSeasonRaceId(int round) {
        return raceRepo.findAll().stream()
            .filter(r -> r.getRound() != null && r.getRound() == round)
            .map(Race::getId).findFirst();
    }

    private static ScheduledRace r27(int round, String name, String circuit, String country,
                                     int month, int day, String circuitId) {
        return new ScheduledRace(null, round, name, circuit, country, LocalDate.of(2027, month, day),
            null, null, "/race/2027/" + round, circuitId);
    }

    // Official 2027 calendar (formula1.com/en/racing/2027). Dates are race day in UTC, like
    // Jolpica's — so Las Vegas (Saturday night local) is listed on the Sunday.
    private static final List<ScheduledRace> SCHEDULE_2027 = List.of(
        r27(1,  "Bahrain Grand Prix",        "Bahrain International Circuit",    "Bahrain",       3, 14, "bahrain"),
        r27(2,  "Saudi Arabian Grand Prix",  "Jeddah Corniche Circuit",          "Saudi Arabia",  3, 21, "jeddah"),
        r27(3,  "Australian Grand Prix",     "Albert Park Grand Prix Circuit",   "Australia",     4, 4,  "albert_park"),
        r27(4,  "Japanese Grand Prix",       "Suzuka Circuit",                   "Japan",         4, 11, "suzuka"),
        r27(5,  "Chinese Grand Prix",        "Shanghai International Circuit",   "China",         4, 18, "shanghai"),
        r27(6,  "Miami Grand Prix",          "Miami International Autodrome",    "USA",           5, 2,  "miami"),
        r27(7,  "Canadian Grand Prix",       "Circuit Gilles Villeneuve",        "Canada",        5, 23, "villeneuve"),
        r27(8,  "Monaco Grand Prix",         "Circuit de Monaco",                "Monaco",        6, 6,  "monaco"),
        r27(9,  "Portuguese Grand Prix",     "Autódromo Internacional do Algarve", "Portugal",    6, 20, "portimao"),
        r27(10, "British Grand Prix",        "Silverstone Circuit",              "United Kingdom", 7, 4,  "silverstone"),
        r27(11, "Austrian Grand Prix",       "Red Bull Ring",                    "Austria",       7, 11, "red_bull_ring"),
        r27(12, "Belgian Grand Prix",        "Circuit de Spa-Francorchamps",     "Belgium",       7, 25, "spa"),
        r27(13, "Hungarian Grand Prix",      "Hungaroring",                      "Hungary",       8, 1,  "hungaroring"),
        r27(14, "Italian Grand Prix",        "Autodromo Nazionale di Monza",     "Italy",         9, 5,  "monza"),
        r27(15, "Spanish Grand Prix",        "Madring",                          "Spain",         9, 12, "madring"),
        r27(16, "Azerbaijan Grand Prix",     "Baku City Circuit",                "Azerbaijan",    9, 26, "baku"),
        r27(17, "Turkish Grand Prix",        "Istanbul Park",                    "Türkiye",       10, 3, "istanbul"),
        r27(18, "Singapore Grand Prix",      "Marina Bay Street Circuit",        "Singapore",     10, 10, "marina_bay"),
        r27(19, "United States Grand Prix",  "Circuit of the Americas",          "USA",           10, 24, "americas"),
        r27(20, "Mexico City Grand Prix",    "Autódromo Hermanos Rodríguez",     "Mexico",        10, 31, "rodriguez"),
        r27(21, "São Paulo Grand Prix",      "Autódromo José Carlos Pace",       "Brazil",        11, 7, "interlagos"),
        r27(22, "Las Vegas Grand Prix",      "Las Vegas Strip Street Circuit",   "USA",           11, 21, "vegas"),
        r27(23, "Qatar Grand Prix",          "Lusail International Circuit",     "Qatar",         12, 5, "losail"),
        r27(24, "Abu Dhabi Grand Prix",      "Yas Marina Circuit",               "UAE",           12, 12, "yas_marina")
    );

    // Wikipedia fallback for 2027 circuits that have no F1 track map
    private static final Map<String, String> WIKI_2027 = Map.of(
        "portimao", "https://en.wikipedia.org/wiki/Algarve_International_Circuit"
    );
}
