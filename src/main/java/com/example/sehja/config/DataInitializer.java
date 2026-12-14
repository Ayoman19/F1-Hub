package com.example.sehja.config;

import com.example.sehja.model.Driver;
import com.example.sehja.model.News;
import com.example.sehja.model.Race;
import com.example.sehja.model.RaceResult;
import com.example.sehja.model.Team;
import com.example.sehja.model.Video;
import com.example.sehja.repository.DriverRepository;
import com.example.sehja.repository.NewsRepository;
import com.example.sehja.repository.RaceRepository;
import com.example.sehja.repository.TeamRepository;
import com.example.sehja.repository.VideoRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;

@Component
public class DataInitializer implements CommandLineRunner {


    private final DriverRepository driverRepo;
    private final RaceRepository raceRepo;
    private final NewsRepository newsRepo;
    private final VideoRepository videoRepo;
    private final TeamRepository teamRepo;

    public DataInitializer(DriverRepository driverRepo,
                           RaceRepository raceRepo,
                           NewsRepository newsRepo,
                           VideoRepository videoRepo,
                           TeamRepository teamRepo) {
        this.driverRepo = driverRepo;
        this.raceRepo = raceRepo;
        this.newsRepo = newsRepo;
        this.videoRepo = videoRepo;
        this.teamRepo = teamRepo;
    }

    @Override
    public void run(String... args) {
        if (driverRepo.count() == 0) seedDrivers();
        if (raceRepo.count() == 0) seedRaces();
        if (newsRepo.count() == 0) seedNews();
        if (videoRepo.count() == 0) seedVideos();
        if (teamRepo.count() == 0) seedTeams();
    }

    private void seedTeams() {
        String logoBase = "https://media.formula1.com/image/upload/c_lfill,w_240/q_auto/v1740000001/common/f1/2026/";
        String carBase = "https://media.formula1.com/image/upload/c_lfill,h_224/q_auto/d_common:f1:2026:fallback:car:2026fallbackcarright.webp/v1740000001/common/f1/2026/";

        Team mercedes = team("Mercedes", "Mercedes-AMG Petronas", 1, 736, 13, "German",
            logoBase + "mercedes/2026mercedeslogowhite.webp",
            carBase + "mercedes/2026mercedescarright.webp");
        mercedes.setFounded(2010);
        mercedes.setBase("Brackley, United Kingdom");
        mercedes.setEngine("Mercedes-AMG");
        mercedes.setPrincipal("Toto Wolff");
        mercedes.setConstructorTitles(9);
        mercedes.setDriverTitles(10);
        mercedes.setTotalWins(144);
        mercedes.setHistory("Mercedes returned to F1 as a constructor in 2010 after a 55-year absence. The team dominated the hybrid era with eight consecutive constructors' titles (2014–2021) and seven drivers' titles for Lewis Hamilton plus one for Nico Rosberg. Mastered the new 2026 regulations from the opening round, winning 13 of 23 Grands Prix to claim a ninth constructors' title, with Andrea Kimi Antonelli crowned world champion.");
        teamRepo.save(mercedes);

        Team ferrari = team("Ferrari", "Scuderia Ferrari", 2, 545, 2, "Italian",
            logoBase + "ferrari/2026ferrarilogowhite.webp",
            carBase + "ferrari/2026ferraricarright.webp");
        ferrari.setFounded(1929);
        ferrari.setBase("Maranello, Italy");
        ferrari.setEngine("Ferrari");
        ferrari.setPrincipal("Fred Vasseur");
        ferrari.setConstructorTitles(16);
        ferrari.setDriverTitles(15);
        ferrari.setTotalWins(251);
        ferrari.setHistory("The Scuderia is the oldest and most successful team in F1, having competed in every championship since the series began in 1950. Sixteen constructors' titles and fifteen drivers' titles — most recently Kimi Räikkönen in 2007. Ferrari signed Lewis Hamilton for 2025 to partner Charles Leclerc, chasing an eighth driver crown for the Prancing Horse.");
        teamRepo.save(ferrari);

        Team mclaren = team("McLaren", "McLaren Formula 1 Team", 4, 484, 3, "British",
            logoBase + "mclaren/2026mclarenlogowhite.webp",
            carBase + "mclaren/2026mclarencarright.webp");
        mclaren.setFounded(1963);
        mclaren.setBase("Woking, United Kingdom");
        mclaren.setEngine("Mercedes");
        mclaren.setPrincipal("Andrea Stella");
        mclaren.setConstructorTitles(10);
        mclaren.setDriverTitles(13);
        mclaren.setTotalWins(202);
        mclaren.setHistory("Founded by New Zealander Bruce McLaren, the team became one of F1's defining names through the Senna–Prost era and beyond. After a long mid-2010s slump McLaren rebuilt under Zak Brown and Andrea Stella, winning the Constructors' title in 2024 and again in 2025, when Lando Norris also took the drivers' crown.");
        teamRepo.save(mclaren);

        Team redbull = team("Red Bull", "Oracle Red Bull Racing", 3, 485, 5, "Austrian",
            logoBase + "redbullracing/2026redbullracinglogowhite.webp",
            carBase + "redbullracing/2026redbullracingcarright.webp");
        redbull.setFounded(2005);
        redbull.setBase("Milton Keynes, United Kingdom");
        redbull.setEngine("Red Bull Ford Powertrains");
        redbull.setPrincipal("Laurent Mekies");
        redbull.setConstructorTitles(6);
        redbull.setDriverTitles(8);
        redbull.setTotalWins(135);
        redbull.setHistory("Red Bull took over the ailing Jaguar team for 2005 and quickly grew into a juggernaut. Sebastian Vettel won four straight titles (2010–13), and Max Verstappen added four more (2021–2024). Now building their own engines with Ford for the 2026 regulations, partnered with Verstappen and 2025 standout Isack Hadjar.");
        teamRepo.save(redbull);

        Team alpine = team("Alpine", "BWT Alpine F1 Team", 6, 89, 0, "French",
            logoBase + "alpine/2026alpinelogowhite.webp",
            carBase + "alpine/2026alpinecarright.webp");
        alpine.setFounded(2021);
        alpine.setBase("Enstone, United Kingdom");
        alpine.setEngine("Mercedes");
        alpine.setPrincipal("Steve Nielsen");
        alpine.setConstructorTitles(2);
        alpine.setDriverTitles(2);
        alpine.setTotalWins(21);
        alpine.setHistory("The Enstone team has competed under many names — Toleman, Benetton, Renault, Lotus, Renault again, and finally Alpine since 2021. The factory carries two constructor and two driver titles (Schumacher 1994–95 with Benetton, Alonso 2005–06 with Renault). Switched from Renault engines to Mercedes power for 2026.");
        teamRepo.save(alpine);

        Team haas = team("Haas", "MoneyGram Haas F1 Team", 7, 32, 0, "American",
            logoBase + "haasf1team/2026haasf1teamlogowhite.webp",
            carBase + "haasf1team/2026haasf1teamcarright.webp");
        haas.setFounded(2016);
        haas.setBase("Kannapolis, USA");
        haas.setEngine("Ferrari");
        haas.setPrincipal("Ayao Komatsu");
        haas.setConstructorTitles(0);
        haas.setDriverTitles(0);
        haas.setTotalWins(0);
        haas.setHistory("F1's only American-licensed constructor of the modern era, founded by NASCAR team owner Gene Haas. The team takes the maximum possible package of components from Ferrari and runs a lean operation. After Komatsu took over as Team Principal in 2024, Haas has steadily climbed the midfield order.");
        teamRepo.save(haas);

        Team rb = team("Racing Bulls", "Visa Cash App Racing Bulls", 5, 116, 0, "Italian",
            logoBase + "racingbulls/2026racingbullslogowhite.webp",
            carBase + "racingbulls/2026racingbullscarright.webp");
        rb.setFounded(2006);
        rb.setBase("Faenza, Italy");
        rb.setEngine("Red Bull Ford Powertrains");
        rb.setPrincipal("Alan Permane");
        rb.setConstructorTitles(0);
        rb.setDriverTitles(0);
        rb.setTotalWins(2);
        rb.setHistory("Red Bull's sister team, established in 2006 after Red Bull purchased Minardi. Known successively as Toro Rosso, AlphaTauri, RB, and now Racing Bulls. Famous for Vettel's stunning Monza win in 2008 and Gasly's 2020 victory at the same circuit. Functions as Red Bull's young-driver proving ground.");
        teamRepo.save(rb);

        Team williams = team("Williams", "Atlassian Williams Racing", 9, 16, 0, "British",
            logoBase + "williams/2026williamslogowhite.webp",
            carBase + "williams/2026williamscarright.webp");
        williams.setFounded(1977);
        williams.setBase("Grove, United Kingdom");
        williams.setEngine("Mercedes");
        williams.setPrincipal("James Vowles");
        williams.setConstructorTitles(9);
        williams.setDriverTitles(7);
        williams.setTotalWins(114);
        williams.setHistory("Founded by Sir Frank Williams and Patrick Head, Williams was a dominant force through the 1980s and 1990s with drivers like Mansell, Prost, Hill and Villeneuve. After more than a decade of decline, the team is being rebuilt under former Mercedes strategist James Vowles, with Carlos Sainz arriving in 2025 to lead the charge.");
        teamRepo.save(williams);

        Team audi = team("Audi", "Audi F1 Team", 8, 29, 0, "German",
            logoBase + "audi/2026audilogowhite.webp",
            carBase + "audi/2026audicarright.webp");
        audi.setFounded(1993);
        audi.setBase("Hinwil, Switzerland");
        audi.setEngine("Audi");
        audi.setPrincipal("Mattia Binotto");
        audi.setConstructorTitles(0);
        audi.setDriverTitles(0);
        audi.setTotalWins(1);
        audi.setHistory("Built on the foundation of the long-running Sauber operation (in F1 since 1993), the team became Audi's full works entry for 2026 with a brand-new Audi-designed power unit. Audi's Le Mans pedigree and works backing make this one of the most-watched long-term projects on the grid.");
        teamRepo.save(audi);

        Team cadillac = team("Cadillac", "Cadillac F1 Team", 11, 0, 0, "American",
            logoBase + "cadillac/2026cadillaclogowhite.webp",
            carBase + "cadillac/2026cadillaccarright.webp");
        cadillac.setFounded(2026);
        cadillac.setBase("Charlotte, USA");
        cadillac.setEngine("Ferrari (customer)");
        cadillac.setPrincipal("Graeme Lowdon");
        cadillac.setConstructorTitles(0);
        cadillac.setDriverTitles(0);
        cadillac.setTotalWins(0);
        cadillac.setHistory("F1's eleventh team, joining for the 2026 regulations. Cadillac is backed by General Motors and TWG Motorsports and operates from Charlotte with technical operations in the UK. Customer Ferrari power for the debut season, with General Motors' own Cadillac-branded engine planned for the end of the decade.");
        teamRepo.save(cadillac);

        Team astonMartin = team("Aston Martin", "Aston Martin Aramco F1 Team", 10, 7, 0, "British",
            logoBase + "astonmartin/2026astonmartinlogowhite.webp",
            carBase + "astonmartin/2026astonmartincarright.webp");
        astonMartin.setFounded(2021);
        astonMartin.setBase("Silverstone, United Kingdom");
        astonMartin.setEngine("Honda");
        astonMartin.setPrincipal("Jonathan Wheatley");
        astonMartin.setConstructorTitles(0);
        astonMartin.setDriverTitles(0);
        astonMartin.setTotalWins(1);
        astonMartin.setHistory("The Silverstone-based team has raced as Jordan, Midland, Spyker, Force India, Racing Point and — since Lawrence Stroll's purchase and 2021 rebrand — Aston Martin. A new factory, Honda works engines and Adrian Newey's arrival promised a big step for 2026, but an overweight car and power-unit problems limited the team to seven points. Jonathan Wheatley takes over as Team Principal for 2027, freeing Newey to focus on the technical side.");
        teamRepo.save(astonMartin);
    }

    private Team team(String name, String fullName, int position, int points, int wins,
                      String nationality, String logoUrl, String carImageUrl) {
        String[] colors = TeamColors.forTeam(name);
        Team t = new Team(name, fullName, position, points, wins, nationality, logoUrl, carImageUrl, colors[0], colors[1]);
        t.setConstructorSlug(TEAM_SLUGS.get(name));
        return t;
    }

    private Driver d(String name, String team, int points, int position,
                     String nationality, String countryCode, int raceNumber,
                     LocalDate dob, String placeOfBirth,
                     int careerWins, int careerPodiums, int championships, int gpEntered,
                     String previousTeams, String bio) {
        Driver dr = new Driver(name, team, points, position);
        dr.setNationality(nationality);
        dr.setCountryCode(countryCode);
        dr.setRaceNumber(raceNumber);
        dr.setDateOfBirth(dob);
        dr.setPlaceOfBirth(placeOfBirth);
        dr.setCareerWins(careerWins);
        dr.setCareerPodiums(careerPodiums);
        dr.setChampionships(championships);
        dr.setGpEntered(gpEntered);
        dr.setPreviousTeams(previousTeams);
        dr.setBio(bio);
        String[] colors = TeamColors.forTeam(team);
        dr.setTeamColor(colors[0]);
        dr.setTeamColorAccent(colors[1]);
        dr.setPhotoUrl(DRIVER_PHOTOS.get(name));
        dr.setDriverSlug(DRIVER_SLUGS.get(name));
        return dr;
    }

    private static final Map<String, String> DRIVER_SLUGS = Map.ofEntries(
        Map.entry("Andrea Kimi Antonelli", "antonelli"),
        Map.entry("George Russell",        "russell"),
        Map.entry("Charles Leclerc",       "leclerc"),
        Map.entry("Lando Norris",          "norris"),
        Map.entry("Lewis Hamilton",        "hamilton"),
        Map.entry("Oscar Piastri",         "piastri"),
        Map.entry("Max Verstappen",        "max_verstappen"),
        Map.entry("Isack Hadjar",          "hadjar"),
        Map.entry("Pierre Gasly",          "gasly"),
        Map.entry("Franco Colapinto",      "colapinto"),
        Map.entry("Esteban Ocon",          "ocon"),
        Map.entry("Oliver Bearman",        "bearman"),
        Map.entry("Liam Lawson",           "lawson"),
        Map.entry("Arvid Lindblad",        "arvid_lindblad"),
        Map.entry("Carlos Sainz",          "sainz"),
        Map.entry("Alexander Albon",       "albon"),
        Map.entry("Nico Hülkenberg",       "hulkenberg"),
        Map.entry("Gabriel Bortoleto",     "bortoleto"),
        Map.entry("Sergio Pérez",          "perez"),
        Map.entry("Valtteri Bottas",       "bottas"),
        Map.entry("Fernando Alonso",       "alonso"),
        Map.entry("Lance Stroll",          "stroll"),
        Map.entry("Yuki Tsunoda",          "tsunoda"),
        Map.entry("Ryo Hirakawa",          "ryo_hirakawa"),
        Map.entry("Rafael Câmara",         "rafael_camara")
    );

    private static final Map<String, String> TEAM_SLUGS = Map.ofEntries(
        Map.entry("Mercedes",     "mercedes"),
        Map.entry("Ferrari",      "ferrari"),
        Map.entry("McLaren",      "mclaren"),
        Map.entry("Red Bull",     "red_bull"),
        Map.entry("Alpine",       "alpine"),
        Map.entry("Haas",         "haas"),
        Map.entry("Racing Bulls",           "rb"),
        Map.entry("Williams",     "williams"),
        Map.entry("Audi",         "audi"),
        Map.entry("Cadillac",     "cadillac"),
        Map.entry("Aston Martin", "aston_martin")
    );

    private static final String F1_DRIVER_BASE = "https://media.formula1.com/image/upload/c_lfill,w_440/q_auto/v1740000001/common/f1/2026/";
    private static final String F1_TRACK_BASE = "https://media.formula1.com/image/upload/c_fit,h_704/q_auto/v1740000001/common/f1/2026/track/2026track";

    private static final Map<String, String> DRIVER_PHOTOS = Map.ofEntries(
        Map.entry("Andrea Kimi Antonelli", F1_DRIVER_BASE + "mercedes/andant01/2026mercedesandant01right.webp"),
        Map.entry("George Russell",        F1_DRIVER_BASE + "mercedes/georus01/2026mercedesgeorus01right.webp"),
        Map.entry("Charles Leclerc",       F1_DRIVER_BASE + "ferrari/chalec01/2026ferrarichalec01right.webp"),
        Map.entry("Lewis Hamilton",        F1_DRIVER_BASE + "ferrari/lewham01/2026ferrarilewham01right.webp"),
        Map.entry("Lando Norris",          F1_DRIVER_BASE + "mclaren/lannor01/2026mclarenlannor01right.webp"),
        Map.entry("Oscar Piastri",         F1_DRIVER_BASE + "mclaren/oscpia01/2026mclarenoscpia01right.webp"),
        Map.entry("Max Verstappen",        F1_DRIVER_BASE + "redbullracing/maxver01/2026redbullracingmaxver01right.webp"),
        Map.entry("Isack Hadjar",          F1_DRIVER_BASE + "redbullracing/isahad01/2026redbullracingisahad01right.webp"),
        Map.entry("Pierre Gasly",          F1_DRIVER_BASE + "alpine/piegas01/2026alpinepiegas01right.webp"),
        Map.entry("Franco Colapinto",      F1_DRIVER_BASE + "alpine/fracol01/2026alpinefracol01right.webp"),
        Map.entry("Esteban Ocon",          F1_DRIVER_BASE + "haasf1team/estoco01/2026haasf1teamestoco01right.webp"),
        Map.entry("Oliver Bearman",        F1_DRIVER_BASE + "haasf1team/olibea01/2026haasf1teamolibea01right.webp"),
        Map.entry("Liam Lawson",           F1_DRIVER_BASE + "racingbulls/lialaw01/2026racingbullslialaw01right.webp"),
        Map.entry("Arvid Lindblad",        F1_DRIVER_BASE + "racingbulls/arvlin01/2026racingbullsarvlin01right.webp"),
        Map.entry("Carlos Sainz",          F1_DRIVER_BASE + "williams/carsai01/2026williamscarsai01right.webp"),
        Map.entry("Alexander Albon",       F1_DRIVER_BASE + "williams/alealb01/2026williamsalealb01right.webp"),
        Map.entry("Nico Hülkenberg",       F1_DRIVER_BASE + "audi/nichul01/2026audinichul01right.webp"),
        Map.entry("Gabriel Bortoleto",     F1_DRIVER_BASE + "audi/gabbor01/2026audigabbor01right.webp"),
        Map.entry("Sergio Pérez",          F1_DRIVER_BASE + "cadillac/serper01/2026cadillacserper01right.webp"),
        Map.entry("Valtteri Bottas",       F1_DRIVER_BASE + "cadillac/valbot01/2026cadillacvalbot01right.webp"),
        Map.entry("Fernando Alonso",       F1_DRIVER_BASE + "astonmartin/feralo01/2026astonmartinferalo01right.webp"),
        Map.entry("Lance Stroll",          F1_DRIVER_BASE + "astonmartin/lanstr01/2026astonmartinlanstr01right.webp"),
        Map.entry("Yuki Tsunoda",          F1_DRIVER_BASE + "racingbulls/yuktsu01/2026racingbullsyuktsu01right.webp"),
        Map.entry("Ryo Hirakawa",          F1_DRIVER_BASE + "haasf1team/ryohir01/2026haasf1teamryohir01right.webp"),
        Map.entry("Rafael Câmara",         F1_DRIVER_BASE + "haasf1team/rafcam01/2026haasf1teamrafcam01right.webp")
    );

    private static final Map<Integer, String> CIRCUIT_LAYOUTS = Map.ofEntries(
        Map.entry(1,  F1_TRACK_BASE + "melbournedetailed.webp"),
        Map.entry(2,  F1_TRACK_BASE + "shanghaidetailed.webp"),
        Map.entry(3,  F1_TRACK_BASE + "suzukadetailed.webp"),
        Map.entry(4,  F1_TRACK_BASE + "miamidetailed.webp"),
        Map.entry(5,  F1_TRACK_BASE + "montrealdetailed.webp"),
        Map.entry(6,  F1_TRACK_BASE + "montecarlodetailed.webp"),
        Map.entry(7,  F1_TRACK_BASE + "catalunyadetailed.webp"),
        Map.entry(8,  F1_TRACK_BASE + "spielbergdetailed.webp"),
        Map.entry(9,  F1_TRACK_BASE + "silverstonedetailed.webp"),
        Map.entry(10, F1_TRACK_BASE + "spafrancorchampsdetailed.webp"),
        Map.entry(11, F1_TRACK_BASE + "hungaroringdetailed.webp"),
        Map.entry(12, F1_TRACK_BASE + "zandvoortdetailed.webp"),
        Map.entry(13, F1_TRACK_BASE + "monzadetailed.webp"),
        Map.entry(14, F1_TRACK_BASE + "madringdetailed.webp"),
        Map.entry(15, F1_TRACK_BASE + "bakudetailed.webp"),
        Map.entry(16, F1_TRACK_BASE + "kualalumpurdetailed.webp"),
        Map.entry(17, F1_TRACK_BASE + "singaporedetailed.webp"),
        Map.entry(18, F1_TRACK_BASE + "austindetailed.webp"),
        Map.entry(19, F1_TRACK_BASE + "mexicocitydetailed.webp"),
        Map.entry(20, F1_TRACK_BASE + "interlagosdetailed.webp"),
        Map.entry(21, F1_TRACK_BASE + "lasvegasdetailed.webp"),
        Map.entry(22, F1_TRACK_BASE + "lusaildetailed.webp"),
        Map.entry(23, F1_TRACK_BASE + "yasmarinadetailed.webp")
    );

    private Race race(String name, String circuit, LocalDate date, String country,
                      int round, int laps, double lengthKm, String description) {
        Race r = new Race(name, circuit, date, country, round, laps, lengthKm, description);
        r.setLayoutUrl(CIRCUIT_LAYOUTS.get(round));
        return r;
    }

    private void seedDrivers() {
        driverRepo.save(d("Andrea Kimi Antonelli", "Mercedes", 442, 1,
            "Italian", "IT", 12, LocalDate.of(2006, 8, 25), "Bologna, Italy",
            10, 21, 1, 47,
            "Mercedes (2025–)",
            "The Bologna-born prodigy graduated straight from F2 into Mercedes' senior seat for 2025 as Lewis Hamilton's replacement. In only his second season he won 10 Grands Prix and clinched the 2026 World Championship in Mexico City, becoming Italy's first drivers' champion since Alberto Ascari in 1953."));

        driverRepo.save(d("George Russell", "Mercedes", 294, 3,
            "British", "GB", 63, LocalDate.of(1998, 2, 15), "King's Lynn, England",
            8, 33, 0, 175,
            "Williams (2019–2021), Mercedes (2022–)",
            "F2 and GP3 champion before reaching F1 with Williams. Promoted to Mercedes alongside Hamilton in 2022 and now the team's most experienced driver."));

        driverRepo.save(d("Charles Leclerc", "Ferrari", 262, 6,
            "Monégasque", "MC", 16, LocalDate.of(1997, 10, 16), "Monte Carlo, Monaco",
            9, 56, 0, 196,
            "Sauber (2018), Ferrari (2019–)",
            "F2 champion in 2017 and Ferrari's golden boy since 2019. A specialist in qualifying, with a long list of pole positions and a string of near-misses for the title."));

        driverRepo.save(d("Lewis Hamilton", "Ferrari", 283, 5,
            "British", "GB", 44, LocalDate.of(1985, 1, 7), "Stevenage, England",
            106, 209, 7, 403,
            "McLaren (2007–2012), Mercedes (2013–2024), Ferrari (2025–)",
            "A seven-time world champion, joint-record holder with Michael Schumacher. Made the headline switch from Mercedes to Ferrari for 2025 in pursuit of an eighth title."));

        driverRepo.save(d("Lando Norris", "McLaren", 284, 4,
            "British", "GB", 1, LocalDate.of(1999, 11, 13), "Bristol, England",
            14, 51, 1, 175,
            "McLaren (2019–)",
            "McLaren academy graduate who has stayed loyal to the team through their rebuild. Took his first F1 win in 2024 and became world champion in 2025, carrying the #1 into 2026 and adding three more victories."));

        driverRepo.save(d("Oscar Piastri", "McLaren", 200, 7,
            "Australian", "AU", 81, LocalDate.of(2001, 4, 6), "Melbourne, Australia",
            9, 31, 0, 93,
            "McLaren (2023–)",
            "Back-to-back F3 and F2 champion before debuting with McLaren in 2023. Quickly established himself as Norris' equal and a future title contender."));

        driverRepo.save(d("Max Verstappen", "Red Bull", 341, 2,
            "Dutch", "NL", 3, LocalDate.of(1997, 9, 30), "Hasselt, Belgium",
            76, 141, 4, 256,
            "Toro Rosso (2015–2016), Red Bull (2016–)",
            "Four-time consecutive world champion (2021–2024). Promoted to Red Bull mid-2016 and became the youngest race winner in F1 history at 18. Finished 2026 as runner-up with five wins, including the season finale in Abu Dhabi — his last race with long-time engineer Gianpiero Lambiase."));

        driverRepo.save(d("Pierre Gasly", "Alpine", 54, 10,
            "French", "FR", 10, LocalDate.of(1996, 2, 7), "Rouen, France",
            1, 5, 0, 201,
            "Toro Rosso (2017–2019), Red Bull (2019), AlphaTauri (2019–2022), Alpine (2023–)",
            "GP2 champion who memorably won the 2020 Italian Grand Prix from 10th on the grid for AlphaTauri. Now Alpine's team leader."));

        driverRepo.save(d("Oliver Bearman", "Haas", 24, 13,
            "British", "GB", 87, LocalDate.of(2005, 5, 8), "Chelmsford, England",
            0, 0, 0, 50,
            "Ferrari reserve / Haas stand-in (2024), Haas (2025–)",
            "Made his F1 debut as a Ferrari super-sub in Saudi Arabia 2024 with less than a day's notice and scored points. Promoted to a full-time Haas seat from 2025."));

        driverRepo.save(d("Liam Lawson", "Racing Bulls", 91, 9,
            "New Zealander", "NZ", 30, LocalDate.of(2002, 2, 11), "Hastings, New Zealand",
            0, 0, 0, 58,
            "AlphaTauri stand-in (2023), RB (2024), Red Bull (start 2025), RB (mid-2025–), Red Bull stand-in (2026)",
            "Stepped in at AlphaTauri after Ricciardo's 2023 injury. Briefly elevated to Red Bull at the start of 2025 before returning to the sister team. Deputised for Isack Hadjar at Red Bull for three rounds in 2026 and finished a career-best ninth in the championship."));

        driverRepo.save(d("Franco Colapinto", "Alpine", 35, 12,
            "Argentine", "AR", 43, LocalDate.of(2003, 5, 27), "Pilar, Argentina",
            0, 0, 0, 50,
            "Williams (2024), Alpine (2025–)",
            "The first Argentine F1 driver in over two decades. Scored points on debut for Williams in 2024 and was poached by Alpine for 2025."));

        driverRepo.save(d("Isack Hadjar", "Red Bull", 130, 8,
            "French", "FR", 6, LocalDate.of(2004, 9, 28), "Paris, France",
            0, 4, 0, 44,
            "RB (2025), Red Bull (2026–)",
            "Impressed in his rookie 2025 campaign with RB and was promoted to the senior Red Bull team alongside Verstappen for 2026."));

        driverRepo.save(d("Carlos Sainz", "Williams", 11, 16,
            "Spanish", "ES", 55, LocalDate.of(1994, 9, 1), "Madrid, Spain",
            4, 29, 0, 255,
            "Toro Rosso (2015–2017), Renault (2017–2018), McLaren (2019–2020), Ferrari (2021–2024), Williams (2025–)",
            "Son of two-time WRC champion Carlos Sainz Sr. Brought race wins back to Ferrari in 2022 and 2024 before moving to lead the Williams revival."));

        driverRepo.save(d("Arvid Lindblad", "Racing Bulls", 38, 11,
            "British", "GB", 15, LocalDate.of(2007, 8, 8), "London, England",
            0, 0, 0, 23,
            "RB (2026–)",
            "Red Bull junior who climbed through F4, FRECA and F2. Joins RB for his rookie F1 campaign in 2026."));

        driverRepo.save(d("Gabriel Bortoleto", "Audi", 15, 14,
            "Brazilian", "BR", 5, LocalDate.of(2004, 10, 14), "São Paulo, Brazil",
            0, 0, 0, 47,
            "Sauber/Kick Sauber (2025), Audi (2026–)",
            "Reigning F2 champion (2024) and an F3 champion before that. Stepped straight onto F1's grid for 2025 with the team that became Audi in 2026."));

        driverRepo.save(d("Esteban Ocon", "Haas", 7, 17,
            "French", "FR", 31, LocalDate.of(1996, 9, 17), "Évreux, France",
            1, 4, 0, 198,
            "Manor (2016), Force India / Racing Point (2017–2018), Renault / Alpine (2020–2024), Haas (2025–)",
            "Took a stunning maiden win at the chaotic 2021 Hungarian GP for Alpine. Moved to Haas in 2025 to lead an upward-trending midfield team."));

        driverRepo.save(d("Alexander Albon", "Williams", 5, 19,
            "Thai", "TH", 23, LocalDate.of(1996, 3, 23), "London, England",
            0, 2, 0, 152,
            "Toro Rosso (2019), Red Bull (2019–2020), Williams (2022–)",
            "Returned to F1 with Williams in 2022 after a year out of the senior series and has consistently delivered above the car's expected level."));

        driverRepo.save(d("Nico Hülkenberg", "Audi", 14, 15,
            "German", "DE", 27, LocalDate.of(1987, 8, 19), "Emmerich am Rhein, Germany",
            0, 1, 0, 277,
            "Williams (2010), Force India (2011–2012, 2014–2016), Sauber (2013), Renault (2017–2019), Racing Point (2020), Aston Martin (2022), Haas (2023–2024), Audi (2025–)",
            "Long-time midfield specialist who finally collected his maiden podium at the 2024 British GP. Anchored Sauber through its transition to Audi for 2026."));

        driverRepo.save(d("Valtteri Bottas", "Cadillac", 0, 23,
            "Finnish", "FI", 77, LocalDate.of(1989, 8, 28), "Nastola, Finland",
            10, 67, 0, 270,
            "Williams (2013–2016), Mercedes (2017–2021), Alfa Romeo / Stake Sauber (2022–2024), Cadillac (2026–)",
            "Five-time runner-up to Hamilton at Mercedes. Returns to a race seat in 2026 to spearhead Cadillac's debut alongside Sergio Pérez."));

        driverRepo.save(d("Sergio Pérez", "Cadillac", 0, 24,
            "Mexican", "MX", 11, LocalDate.of(1990, 1, 26), "Guadalajara, Mexico",
            6, 39, 0, 306,
            "Sauber (2011–2012), McLaren (2013), Force India / Racing Point / Aston Martin (2014–2020), Red Bull (2021–2024), Cadillac (2026–)",
            "F1's most experienced active Mexican driver. Won six grands prix for Red Bull and returns from a year out alongside Bottas at Cadillac."));

        driverRepo.save(d("Lance Stroll", "Aston Martin", 0, 22,
            "Canadian", "CA", 18, LocalDate.of(1998, 10, 29), "Montreal, Canada",
            0, 3, 0, 214,
            "Williams (2017–2018), Racing Point / Aston Martin (2019–)",
            "F3 European champion who debuted with Williams aged 18. Now in his eighth season with the family-owned Aston Martin team."));

        driverRepo.save(d("Fernando Alonso", "Aston Martin", 7, 18,
            "Spanish", "ES", 14, LocalDate.of(1981, 7, 29), "Oviedo, Spain",
            32, 106, 2, 451,
            "Minardi (2001), Renault (2003–2006, 2008–2009), McLaren (2007, 2015–2018), Ferrari (2010–2014), Alpine (2021–2022), Aston Martin (2023–)",
            "Two-time world champion (2005, 2006) and the most experienced driver on the grid. Still chasing a third title with Aston Martin's long-term project."));

        driverRepo.save(d("Yuki Tsunoda", "Racing Bulls", 1, 20,
            "Japanese", "JP", 22, LocalDate.of(2000, 5, 11), "Sagamihara, Japan",
            0, 0, 0, 117,
            "AlphaTauri / RB (2021–2024), Red Bull (early 2025), Racing Bulls (2026–)",
            "Japan's first F1 race winner in a generation isn't here yet, but Tsunoda has become a mid-2020s regular. Called back into a Racing Bulls seat for three rounds in 2026 while Lawson deputised at Red Bull."));

        driverRepo.save(d("Ryo Hirakawa", "Haas", 1, 21,
            "Japanese", "JP", 50, LocalDate.of(1994, 3, 7), "Japan",
            0, 0, 0, 1,
            "Haas stand-in (2026)",
            "Le Mans winner and Super GT champion who serves as Haas' reserve driver. Scored a point on his Grand Prix debut in Mexico City in 2026."));

        driverRepo.save(d("Rafael Câmara", "Haas", 0, 25,
            "Brazilian", "BR", 51, LocalDate.of(2005, 5, 5), "Brazil",
            0, 0, 0, 4,
            "Haas (2026)",
            "Ferrari Driver Academy member and 2024 FRECA champion. Took over the second Haas seat for the final four rounds of 2026, starting with his home race at Interlagos."));
    }

    private void seedRaces() {
        Race r1 = race("Australian Grand Prix", "Albert Park Grand Prix Circuit",
            LocalDate.of(2026, 3, 8), "Australia", 1, 58, 5.278,
            "The traditional season opener winds through Melbourne's Albert Park. Mostly fast, with technical chicanes by the lake.");
        r1.addResult(new RaceResult(1, "George Russell", "Mercedes", "1:23:06.801", 25, 1, "Finished"));
        r1.addResult(new RaceResult(2, "Andrea Kimi Antonelli", "Mercedes", "+2.974", 18, 2, "Finished"));
        r1.addResult(new RaceResult(3, "Charles Leclerc", "Ferrari", "+15.519", 15, 4, "Finished"));
        r1.addResult(new RaceResult(4, "Lewis Hamilton", "Ferrari", "+16.144", 12, 7, "Finished"));
        r1.addResult(new RaceResult(5, "Lando Norris", "McLaren", "+51.741", 10, 6, "Finished"));
        r1.addResult(new RaceResult(6, "Max Verstappen", "Red Bull", "+54.617", 8, 20, "Finished"));
        r1.addResult(new RaceResult(7, "Oliver Bearman", "Haas", "+1 lap", 6, 12, "Lapped"));
        r1.addResult(new RaceResult(8, "Arvid Lindblad", "Racing Bulls", "+1 lap", 4, 9, "Lapped"));
        r1.addResult(new RaceResult(9, "Gabriel Bortoleto", "Audi", "+1 lap", 2, 10, "Lapped"));
        r1.addResult(new RaceResult(10, "Pierre Gasly", "Alpine", "+1 lap", 1, 14, "Lapped"));
        r1.addResult(new RaceResult(11, "Esteban Ocon", "Haas", "+1 lap", 0, 13, "Lapped"));
        r1.addResult(new RaceResult(12, "Alexander Albon", "Williams", "+1 lap", 0, 15, "Lapped"));
        r1.addResult(new RaceResult(13, "Liam Lawson", "Racing Bulls", "+1 lap", 0, 8, "Lapped"));
        r1.addResult(new RaceResult(14, "Franco Colapinto", "Alpine", "+2 laps", 0, 16, "Lapped"));
        r1.addResult(new RaceResult(15, "Carlos Sainz", "Williams", "+2 laps", 0, 21, "Lapped"));
        r1.addResult(new RaceResult(16, "Sergio Pérez", "Cadillac", "+3 laps", 0, 18, "Lapped"));
        r1.addResult(new RaceResult(17, "Lance Stroll", "Aston Martin", "+15 laps", 0, 22, "Lapped"));
        r1.addResult(new RaceResult(18, "Fernando Alonso", "Aston Martin", "DNF", 0, 17, "Retired"));
        r1.addResult(new RaceResult(19, "Valtteri Bottas", "Cadillac", "DNF", 0, 19, "Retired"));
        r1.addResult(new RaceResult(20, "Isack Hadjar", "Red Bull", "DNF", 0, 3, "Retired"));
        r1.addResult(new RaceResult(21, "Oscar Piastri", "McLaren", "DNS", 0, 5, "Did not start"));
        r1.addResult(new RaceResult(22, "Nico Hülkenberg", "Audi", "DNS", 0, 11, "Did not start"));
        raceRepo.save(r1);

        Race r2 = race("Chinese Grand Prix", "Shanghai International Circuit",
            LocalDate.of(2026, 3, 15), "China", 2, 56, 5.451,
            "The 'snail-shell' Turn 1-3 sequence is the signature, opening into one of F1's longest straights down the back.");
        r2.addResult(new RaceResult(1, "Andrea Kimi Antonelli", "Mercedes", "1:33:15.607", 25, 1, "Finished"));
        r2.addResult(new RaceResult(2, "George Russell", "Mercedes", "+5.515", 18, 2, "Finished"));
        r2.addResult(new RaceResult(3, "Lewis Hamilton", "Ferrari", "+25.267", 15, 3, "Finished"));
        r2.addResult(new RaceResult(4, "Charles Leclerc", "Ferrari", "+28.894", 12, 4, "Finished"));
        r2.addResult(new RaceResult(5, "Oliver Bearman", "Haas", "+57.268", 10, 10, "Finished"));
        r2.addResult(new RaceResult(6, "Pierre Gasly", "Alpine", "+59.647", 8, 7, "Finished"));
        r2.addResult(new RaceResult(7, "Liam Lawson", "Racing Bulls", "+1:20.588", 6, 14, "Finished"));
        r2.addResult(new RaceResult(8, "Isack Hadjar", "Red Bull", "+1:27.247", 4, 9, "Finished"));
        r2.addResult(new RaceResult(9, "Carlos Sainz", "Williams", "+1 lap", 2, 17, "Lapped"));
        r2.addResult(new RaceResult(10, "Franco Colapinto", "Alpine", "+1 lap", 1, 12, "Lapped"));
        r2.addResult(new RaceResult(11, "Nico Hülkenberg", "Audi", "+1 lap", 0, 11, "Lapped"));
        r2.addResult(new RaceResult(12, "Arvid Lindblad", "Racing Bulls", "+1 lap", 0, 15, "Lapped"));
        r2.addResult(new RaceResult(13, "Valtteri Bottas", "Cadillac", "+1 lap", 0, 19, "Lapped"));
        r2.addResult(new RaceResult(14, "Esteban Ocon", "Haas", "+1 lap", 0, 13, "Lapped"));
        r2.addResult(new RaceResult(15, "Sergio Pérez", "Cadillac", "+1 lap", 0, 21, "Lapped"));
        r2.addResult(new RaceResult(16, "Max Verstappen", "Red Bull", "DNF", 0, 8, "Retired"));
        r2.addResult(new RaceResult(17, "Fernando Alonso", "Aston Martin", "DNF", 0, 18, "Retired"));
        r2.addResult(new RaceResult(18, "Lance Stroll", "Aston Martin", "DNF", 0, 20, "Retired"));
        r2.addResult(new RaceResult(19, "Oscar Piastri", "McLaren", "DNS", 0, 5, "Did not start"));
        r2.addResult(new RaceResult(20, "Lando Norris", "McLaren", "DNS", 0, 6, "Did not start"));
        r2.addResult(new RaceResult(21, "Gabriel Bortoleto", "Audi", "DNS", 0, 16, "Did not start"));
        r2.addResult(new RaceResult(22, "Alexander Albon", "Williams", "DNS", 0, 22, "Did not start"));
        raceRepo.save(r2);

        Race r3 = race("Japanese Grand Prix", "Suzuka Circuit",
            LocalDate.of(2026, 3, 29), "Japan", 3, 53, 5.807,
            "Suzuka's figure-eight layout features the legendary 130R and the high-speed Esses — a driver favourite.");
        r3.addResult(new RaceResult(1, "Andrea Kimi Antonelli", "Mercedes", "1:28:03.403", 25, 1, "Finished"));
        r3.addResult(new RaceResult(2, "Oscar Piastri", "McLaren", "+13.722", 18, 3, "Finished"));
        r3.addResult(new RaceResult(3, "Charles Leclerc", "Ferrari", "+15.270", 15, 4, "Finished"));
        r3.addResult(new RaceResult(4, "George Russell", "Mercedes", "+15.754", 12, 2, "Finished"));
        r3.addResult(new RaceResult(5, "Lando Norris", "McLaren", "+23.479", 10, 5, "Finished"));
        r3.addResult(new RaceResult(6, "Lewis Hamilton", "Ferrari", "+25.037", 8, 6, "Finished"));
        r3.addResult(new RaceResult(7, "Pierre Gasly", "Alpine", "+32.340", 6, 7, "Finished"));
        r3.addResult(new RaceResult(8, "Max Verstappen", "Red Bull", "+32.677", 4, 11, "Finished"));
        r3.addResult(new RaceResult(9, "Liam Lawson", "Racing Bulls", "+50.180", 2, 14, "Finished"));
        r3.addResult(new RaceResult(10, "Esteban Ocon", "Haas", "+51.216", 1, 12, "Finished"));
        r3.addResult(new RaceResult(11, "Nico Hülkenberg", "Audi", "+52.280", 0, 13, "Finished"));
        r3.addResult(new RaceResult(12, "Isack Hadjar", "Red Bull", "+56.154", 0, 8, "Finished"));
        r3.addResult(new RaceResult(13, "Gabriel Bortoleto", "Audi", "+59.078", 0, 9, "Finished"));
        r3.addResult(new RaceResult(14, "Arvid Lindblad", "Racing Bulls", "+59.848", 0, 10, "Finished"));
        r3.addResult(new RaceResult(15, "Carlos Sainz", "Williams", "+1:05.008", 0, 16, "Finished"));
        r3.addResult(new RaceResult(16, "Franco Colapinto", "Alpine", "+1:05.773", 0, 15, "Finished"));
        r3.addResult(new RaceResult(17, "Sergio Pérez", "Cadillac", "+1:32.453", 0, 19, "Finished"));
        r3.addResult(new RaceResult(18, "Fernando Alonso", "Aston Martin", "+1 lap", 0, 21, "Lapped"));
        r3.addResult(new RaceResult(19, "Valtteri Bottas", "Cadillac", "+1 lap", 0, 20, "Lapped"));
        r3.addResult(new RaceResult(20, "Alexander Albon", "Williams", "+2 laps", 0, 17, "Lapped"));
        r3.addResult(new RaceResult(21, "Lance Stroll", "Aston Martin", "DNF", 0, 22, "Retired"));
        r3.addResult(new RaceResult(22, "Oliver Bearman", "Haas", "DNF", 0, 18, "Retired"));
        raceRepo.save(r3);

        Race r4 = race("Miami Grand Prix", "Miami International Autodrome",
            LocalDate.of(2026, 5, 3), "USA", 4, 57, 5.412,
            "A modern street-style circuit threading around the Hard Rock Stadium, mixing high-speed straights with technical infield sections.");
        r4.addResult(new RaceResult(1, "Andrea Kimi Antonelli", "Mercedes", "1:33:19.273", 25, 1, "Finished"));
        r4.addResult(new RaceResult(2, "Lando Norris", "McLaren", "+3.264", 18, 4, "Finished"));
        r4.addResult(new RaceResult(3, "Oscar Piastri", "McLaren", "+27.092", 15, 7, "Finished"));
        r4.addResult(new RaceResult(4, "George Russell", "Mercedes", "+43.051", 12, 5, "Finished"));
        r4.addResult(new RaceResult(5, "Max Verstappen", "Red Bull", "+48.949", 10, 2, "Finished"));
        r4.addResult(new RaceResult(6, "Lewis Hamilton", "Ferrari", "+53.753", 8, 6, "Finished"));
        r4.addResult(new RaceResult(7, "Franco Colapinto", "Alpine", "+1:01.871", 6, 8, "Finished"));
        r4.addResult(new RaceResult(8, "Charles Leclerc", "Ferrari", "+1:04.245", 4, 3, "Finished"));
        r4.addResult(new RaceResult(9, "Carlos Sainz", "Williams", "+1:22.072", 2, 13, "Finished"));
        r4.addResult(new RaceResult(10, "Alexander Albon", "Williams", "+1:30.972", 1, 15, "Finished"));
        r4.addResult(new RaceResult(11, "Oliver Bearman", "Haas", "+1 lap", 0, 12, "Lapped"));
        r4.addResult(new RaceResult(12, "Gabriel Bortoleto", "Audi", "+1 lap", 0, 21, "Lapped"));
        r4.addResult(new RaceResult(13, "Esteban Ocon", "Haas", "+1 lap", 0, 14, "Lapped"));
        r4.addResult(new RaceResult(14, "Arvid Lindblad", "Racing Bulls", "+1 lap", 0, 16, "Lapped"));
        r4.addResult(new RaceResult(15, "Fernando Alonso", "Aston Martin", "+1 lap", 0, 17, "Lapped"));
        r4.addResult(new RaceResult(16, "Sergio Pérez", "Cadillac", "+1 lap", 0, 20, "Lapped"));
        r4.addResult(new RaceResult(17, "Lance Stroll", "Aston Martin", "+1 lap", 0, 18, "Lapped"));
        r4.addResult(new RaceResult(18, "Valtteri Bottas", "Cadillac", "+2 laps", 0, 19, "Lapped"));
        r4.addResult(new RaceResult(19, "Nico Hülkenberg", "Audi", "DNF", 0, 10, "Retired"));
        r4.addResult(new RaceResult(20, "Liam Lawson", "Racing Bulls", "DNF", 0, 11, "Retired"));
        r4.addResult(new RaceResult(21, "Pierre Gasly", "Alpine", "DNF", 0, 9, "Retired"));
        r4.addResult(new RaceResult(22, "Isack Hadjar", "Red Bull", "DNF", 0, 22, "Retired"));
        raceRepo.save(r4);

        Race r5 = race("Canadian Grand Prix", "Circuit Gilles Villeneuve",
            LocalDate.of(2026, 5, 24), "Canada", 5, 70, 4.361,
            "Built on Île Notre-Dame, this stop-start layout is famous for the 'Wall of Champions' at the final chicane.");
        r5.addResult(new RaceResult(1, "Andrea Kimi Antonelli", "Mercedes", "1:28:15.758", 25, 2, "Finished"));
        r5.addResult(new RaceResult(2, "Lewis Hamilton", "Ferrari", "+10.768", 18, 5, "Finished"));
        r5.addResult(new RaceResult(3, "Max Verstappen", "Red Bull", "+11.276", 15, 6, "Finished"));
        r5.addResult(new RaceResult(4, "Charles Leclerc", "Ferrari", "+44.151", 12, 8, "Finished"));
        r5.addResult(new RaceResult(5, "Isack Hadjar", "Red Bull", "+1 lap", 10, 7, "Lapped"));
        r5.addResult(new RaceResult(6, "Franco Colapinto", "Alpine", "+1 lap", 8, 10, "Lapped"));
        r5.addResult(new RaceResult(7, "Liam Lawson", "Racing Bulls", "+1 lap", 6, 12, "Lapped"));
        r5.addResult(new RaceResult(8, "Pierre Gasly", "Alpine", "+1 lap", 4, 14, "Lapped"));
        r5.addResult(new RaceResult(9, "Carlos Sainz", "Williams", "+1 lap", 2, 15, "Lapped"));
        r5.addResult(new RaceResult(10, "Oliver Bearman", "Haas", "+1 lap", 1, 16, "Lapped"));
        r5.addResult(new RaceResult(11, "Oscar Piastri", "McLaren", "+2 laps", 0, 4, "Lapped"));
        r5.addResult(new RaceResult(12, "Nico Hülkenberg", "Audi", "+2 laps", 0, 11, "Lapped"));
        r5.addResult(new RaceResult(13, "Gabriel Bortoleto", "Audi", "+2 laps", 0, 13, "Lapped"));
        r5.addResult(new RaceResult(14, "Esteban Ocon", "Haas", "+2 laps", 0, 17, "Lapped"));
        r5.addResult(new RaceResult(15, "Lance Stroll", "Aston Martin", "+4 laps", 0, 22, "Lapped"));
        r5.addResult(new RaceResult(16, "Valtteri Bottas", "Cadillac", "+4 laps", 0, 21, "Lapped"));
        r5.addResult(new RaceResult(17, "Sergio Pérez", "Cadillac", "DNF", 0, 20, "Retired"));
        r5.addResult(new RaceResult(18, "Lando Norris", "McLaren", "DNF", 0, 3, "Retired"));
        r5.addResult(new RaceResult(19, "George Russell", "Mercedes", "DNF", 0, 1, "Retired"));
        r5.addResult(new RaceResult(20, "Fernando Alonso", "Aston Martin", "DNF", 0, 19, "Retired"));
        r5.addResult(new RaceResult(21, "Alexander Albon", "Williams", "DNF", 0, 18, "Retired"));
        r5.addResult(new RaceResult(22, "Arvid Lindblad", "Racing Bulls", "DNS", 0, 9, "Did not start"));
        raceRepo.save(r5);

        Race r6 = race("Monaco Grand Prix", "Circuit de Monaco",
            LocalDate.of(2026, 6, 7), "Monaco", 6, 78, 3.337,
            "The crown jewel — narrow streets, no run-off, and qualifying that effectively decides the race.");
        r6.addResult(new RaceResult(1, "Andrea Kimi Antonelli", "Mercedes", "2:23:31.243", 25, 1, "Finished"));
        r6.addResult(new RaceResult(2, "Lewis Hamilton", "Ferrari", "+6.271", 18, 3, "Finished"));
        r6.addResult(new RaceResult(3, "Isack Hadjar", "Red Bull", "+23.394", 15, 5, "Finished"));
        r6.addResult(new RaceResult(4, "Oscar Piastri", "McLaren", "+24.261", 12, 7, "Finished"));
        r6.addResult(new RaceResult(5, "Liam Lawson", "Racing Bulls", "+26.553", 10, 10, "Finished"));
        r6.addResult(new RaceResult(6, "Arvid Lindblad", "Racing Bulls", "+29.010", 8, 15, "Finished"));
        r6.addResult(new RaceResult(7, "Pierre Gasly", "Alpine", "+30.369", 6, 9, "Finished"));
        r6.addResult(new RaceResult(8, "Alexander Albon", "Williams", "+33.413", 4, 11, "Finished"));
        r6.addResult(new RaceResult(9, "Esteban Ocon", "Haas", "+37.140", 2, 17, "Finished"));
        r6.addResult(new RaceResult(10, "Fernando Alonso", "Aston Martin", "+41.899", 1, 21, "Finished"));
        r6.addResult(new RaceResult(11, "Gabriel Bortoleto", "Audi", "+42.748", 0, 16, "Finished"));
        r6.addResult(new RaceResult(12, "George Russell", "Mercedes", "+43.353", 0, 6, "Finished"));
        r6.addResult(new RaceResult(13, "Nico Hülkenberg", "Audi", "+44.102", 0, 13, "Finished"));
        r6.addResult(new RaceResult(14, "Franco Colapinto", "Alpine", "+48.964", 0, 14, "Finished"));
        r6.addResult(new RaceResult(15, "Sergio Pérez", "Cadillac", "+49.153", 0, 18, "Finished"));
        r6.addResult(new RaceResult(16, "Carlos Sainz", "Williams", "DNF", 0, 12, "Retired"));
        r6.addResult(new RaceResult(17, "Charles Leclerc", "Ferrari", "DNF", 0, 4, "Retired"));
        r6.addResult(new RaceResult(18, "Lance Stroll", "Aston Martin", "DNF", 0, 22, "Retired"));
        r6.addResult(new RaceResult(19, "Lando Norris", "McLaren", "DNF", 0, 8, "Retired"));
        r6.addResult(new RaceResult(20, "Oliver Bearman", "Haas", "DNF", 0, 19, "Retired"));
        r6.addResult(new RaceResult(21, "Valtteri Bottas", "Cadillac", "DNF", 0, 20, "Retired"));
        r6.addResult(new RaceResult(22, "Max Verstappen", "Red Bull", "DNF", 0, 2, "Retired"));
        raceRepo.save(r6);

        Race r7 = race("Barcelona Grand Prix", "Circuit de Barcelona-Catalunya",
            LocalDate.of(2026, 6, 14), "Spain", 7, 66, 4.657,
            "The pre-season testing benchmark. Long sweepers in sector one punish any aerodynamic weakness.");
        r7.addResult(new RaceResult(1, "Lewis Hamilton", "Ferrari", "1:32:28.105", 25, 2, "Finished"));
        r7.addResult(new RaceResult(2, "George Russell", "Mercedes", "+19.561", 18, 1, "Finished"));
        r7.addResult(new RaceResult(3, "Lando Norris", "McLaren", "+23.719", 15, 4, "Finished"));
        r7.addResult(new RaceResult(4, "Max Verstappen", "Red Bull", "+40.497", 12, 5, "Finished"));
        r7.addResult(new RaceResult(5, "Oscar Piastri", "McLaren", "+58.661", 10, 7, "Finished"));
        r7.addResult(new RaceResult(6, "Isack Hadjar", "Red Bull", "+1 lap", 8, 6, "Lapped"));
        r7.addResult(new RaceResult(7, "Pierre Gasly", "Alpine", "+1 lap", 6, 14, "Lapped"));
        r7.addResult(new RaceResult(8, "Liam Lawson", "Racing Bulls", "+1 lap", 4, 8, "Lapped"));
        r7.addResult(new RaceResult(9, "Arvid Lindblad", "Racing Bulls", "+1 lap", 2, 11, "Lapped"));
        r7.addResult(new RaceResult(10, "Franco Colapinto", "Alpine", "+1 lap", 1, 13, "Lapped"));
        r7.addResult(new RaceResult(11, "Gabriel Bortoleto", "Audi", "+2 laps", 0, 12, "Lapped"));
        r7.addResult(new RaceResult(12, "Carlos Sainz", "Williams", "+2 laps", 0, 16, "Lapped"));
        r7.addResult(new RaceResult(13, "Esteban Ocon", "Haas", "+2 laps", 0, 17, "Lapped"));
        r7.addResult(new RaceResult(14, "Sergio Pérez", "Cadillac", "+3 laps", 0, 19, "Lapped"));
        r7.addResult(new RaceResult(15, "Charles Leclerc", "Ferrari", "DNF", 0, 10, "Retired"));
        r7.addResult(new RaceResult(16, "Andrea Kimi Antonelli", "Mercedes", "DNF", 0, 3, "Retired"));
        r7.addResult(new RaceResult(17, "Oliver Bearman", "Haas", "DNF", 0, 15, "Retired"));
        r7.addResult(new RaceResult(18, "Alexander Albon", "Williams", "+11 laps", 0, 18, "Lapped"));
        r7.addResult(new RaceResult(19, "Fernando Alonso", "Aston Martin", "DNF", 0, 22, "Retired"));
        r7.addResult(new RaceResult(20, "Nico Hülkenberg", "Audi", "DNF", 0, 9, "Retired"));
        r7.addResult(new RaceResult(21, "Valtteri Bottas", "Cadillac", "DNF", 0, 20, "Retired"));
        r7.addResult(new RaceResult(22, "Lance Stroll", "Aston Martin", "DNF", 0, 21, "Retired"));
        raceRepo.save(r7);

        Race r8 = race("Austrian Grand Prix", "Red Bull Ring",
            LocalDate.of(2026, 6, 28), "Austria", 8, 71, 4.318,
            "Short, sharp, and set in the Styrian mountains. Only ten corners but plenty of elevation.");
        r8.addResult(new RaceResult(1, "George Russell", "Mercedes", "1:26:37.979", 25, 1, "Finished"));
        r8.addResult(new RaceResult(2, "Max Verstappen", "Red Bull", "+1.611", 18, 5, "Finished"));
        r8.addResult(new RaceResult(3, "Andrea Kimi Antonelli", "Mercedes", "+1.986", 15, 4, "Finished"));
        r8.addResult(new RaceResult(4, "Oscar Piastri", "McLaren", "+21.809", 12, 7, "Finished"));
        r8.addResult(new RaceResult(5, "Lewis Hamilton", "Ferrari", "+26.393", 10, 3, "Finished"));
        r8.addResult(new RaceResult(6, "Isack Hadjar", "Red Bull", "+29.399", 8, 8, "Finished"));
        r8.addResult(new RaceResult(7, "Lando Norris", "McLaren", "+31.505", 6, 6, "Finished"));
        r8.addResult(new RaceResult(8, "Charles Leclerc", "Ferrari", "+45.659", 4, 2, "Finished"));
        r8.addResult(new RaceResult(9, "Liam Lawson", "Racing Bulls", "+1 lap", 2, 9, "Lapped"));
        r8.addResult(new RaceResult(10, "Arvid Lindblad", "Racing Bulls", "+1 lap", 1, 10, "Lapped"));
        r8.addResult(new RaceResult(11, "Gabriel Bortoleto", "Audi", "+1 lap", 0, 12, "Lapped"));
        r8.addResult(new RaceResult(12, "Nico Hülkenberg", "Audi", "+1 lap", 0, 14, "Lapped"));
        r8.addResult(new RaceResult(13, "Pierre Gasly", "Alpine", "+1 lap", 0, 11, "Lapped"));
        r8.addResult(new RaceResult(14, "Oliver Bearman", "Haas", "+1 lap", 0, 13, "Lapped"));
        r8.addResult(new RaceResult(15, "Franco Colapinto", "Alpine", "+1 lap", 0, 16, "Lapped"));
        r8.addResult(new RaceResult(16, "Esteban Ocon", "Haas", "+2 laps", 0, 15, "Lapped"));
        r8.addResult(new RaceResult(17, "Alexander Albon", "Williams", "+2 laps", 0, 18, "Lapped"));
        r8.addResult(new RaceResult(18, "Fernando Alonso", "Aston Martin", "+3 laps", 0, 21, "Lapped"));
        r8.addResult(new RaceResult(19, "Lance Stroll", "Aston Martin", "DNF", 0, 22, "Retired"));
        r8.addResult(new RaceResult(20, "Carlos Sainz", "Williams", "DNF", 0, 17, "Retired"));
        r8.addResult(new RaceResult(21, "Sergio Pérez", "Cadillac", "DNF", 0, 19, "Retired"));
        r8.addResult(new RaceResult(22, "Valtteri Bottas", "Cadillac", "DNF", 0, 20, "Retired"));
        raceRepo.save(r8);

        Race r9 = race("British Grand Prix", "Silverstone Circuit",
            LocalDate.of(2026, 7, 5), "United Kingdom", 9, 52, 5.891,
            "F1's spiritual home. Maggotts–Becketts–Chapel is one of the most demanding corner sequences on the calendar.");
        r9.addResult(new RaceResult(1, "Charles Leclerc", "Ferrari", "1:27:11.335", 25, 2, "Finished"));
        r9.addResult(new RaceResult(2, "George Russell", "Mercedes", "+0.427", 18, 4, "Finished"));
        r9.addResult(new RaceResult(3, "Lewis Hamilton", "Ferrari", "+0.772", 15, 3, "Finished"));
        r9.addResult(new RaceResult(4, "Lando Norris", "McLaren", "+1.149", 12, 6, "Finished"));
        r9.addResult(new RaceResult(5, "Isack Hadjar", "Red Bull", "+1.598", 10, 5, "Finished"));
        r9.addResult(new RaceResult(6, "Liam Lawson", "Racing Bulls", "+2.023", 8, 10, "Finished"));
        r9.addResult(new RaceResult(7, "Arvid Lindblad", "Racing Bulls", "+2.214", 6, 9, "Finished"));
        r9.addResult(new RaceResult(8, "Gabriel Bortoleto", "Audi", "+2.413", 4, 11, "Finished"));
        r9.addResult(new RaceResult(9, "Franco Colapinto", "Alpine", "+3.229", 2, 19, "Finished"));
        r9.addResult(new RaceResult(10, "Pierre Gasly", "Alpine", "+3.445", 1, 15, "Finished"));
        r9.addResult(new RaceResult(11, "Oscar Piastri", "McLaren", "+4.014", 0, 8, "Finished"));
        r9.addResult(new RaceResult(12, "Oliver Bearman", "Haas", "+5.245", 0, 13, "Finished"));
        r9.addResult(new RaceResult(13, "Esteban Ocon", "Haas", "+5.512", 0, 17, "Finished"));
        r9.addResult(new RaceResult(14, "Sergio Pérez", "Cadillac", "+7.403", 0, 20, "Finished"));
        r9.addResult(new RaceResult(15, "Andrea Kimi Antonelli", "Mercedes", "+8.005", 0, 1, "Finished"));
        r9.addResult(new RaceResult(16, "Valtteri Bottas", "Cadillac", "+8.162", 0, 18, "Finished"));
        r9.addResult(new RaceResult(17, "Carlos Sainz", "Williams", "+1 lap", 0, 14, "Lapped"));
        r9.addResult(new RaceResult(18, "Fernando Alonso", "Aston Martin", "+1 lap", 0, 21, "Lapped"));
        r9.addResult(new RaceResult(19, "Lance Stroll", "Aston Martin", "+1 lap", 0, 22, "Lapped"));
        r9.addResult(new RaceResult(20, "Max Verstappen", "Red Bull", "DNF", 0, 7, "Retired"));
        r9.addResult(new RaceResult(21, "Alexander Albon", "Williams", "DNF", 0, 16, "Retired"));
        r9.addResult(new RaceResult(22, "Nico Hülkenberg", "Audi", "DNF", 0, 12, "Retired"));
        raceRepo.save(r9);

        Race r10 = race("Belgian Grand Prix", "Circuit de Spa-Francorchamps",
            LocalDate.of(2026, 7, 19), "Belgium", 10, 44, 7.004,
            "The longest lap of the year, snaking through the Ardennes forest. Eau Rouge into Raidillon is iconic.");
        r10.addResult(new RaceResult(1, "Andrea Kimi Antonelli", "Mercedes", "1:24:42.479", 25, 1, "Finished"));
        r10.addResult(new RaceResult(2, "Charles Leclerc", "Ferrari", "+1.952", 18, 4, "Finished"));
        r10.addResult(new RaceResult(3, "Max Verstappen", "Red Bull", "+11.586", 15, 2, "Finished"));
        r10.addResult(new RaceResult(4, "Lewis Hamilton", "Ferrari", "+17.245", 12, 5, "Finished"));
        r10.addResult(new RaceResult(5, "Oscar Piastri", "McLaren", "+18.988", 10, 6, "Finished"));
        r10.addResult(new RaceResult(6, "Isack Hadjar", "Red Bull", "+23.307", 8, 21, "Finished"));
        r10.addResult(new RaceResult(7, "Lando Norris", "McLaren", "+24.014", 6, 13, "Finished"));
        r10.addResult(new RaceResult(8, "Gabriel Bortoleto", "Audi", "+49.140", 4, 8, "Finished"));
        r10.addResult(new RaceResult(9, "Arvid Lindblad", "Racing Bulls", "+50.406", 2, 7, "Finished"));
        r10.addResult(new RaceResult(10, "Franco Colapinto", "Alpine", "+1:16.037", 1, 11, "Finished"));
        r10.addResult(new RaceResult(11, "Pierre Gasly", "Alpine", "+1:16.991", 0, 10, "Finished"));
        r10.addResult(new RaceResult(12, "Liam Lawson", "Racing Bulls", "+1:17.523", 0, 9, "Finished"));
        r10.addResult(new RaceResult(13, "Nico Hülkenberg", "Audi", "+1:18.348", 0, 12, "Finished"));
        r10.addResult(new RaceResult(14, "Oliver Bearman", "Haas", "+1:34.465", 0, 14, "Finished"));
        r10.addResult(new RaceResult(15, "Alexander Albon", "Williams", "+1:44.684", 0, 15, "Finished"));
        r10.addResult(new RaceResult(16, "Carlos Sainz", "Williams", "+1:45.856", 0, 19, "Finished"));
        r10.addResult(new RaceResult(17, "Esteban Ocon", "Haas", "+1:50.925", 0, 16, "Finished"));
        r10.addResult(new RaceResult(18, "Valtteri Bottas", "Cadillac", "+1 lap", 0, 17, "Lapped"));
        r10.addResult(new RaceResult(19, "Fernando Alonso", "Aston Martin", "+2 laps", 0, 22, "Lapped"));
        r10.addResult(new RaceResult(20, "Lance Stroll", "Aston Martin", "DNF", 0, 20, "Retired"));
        r10.addResult(new RaceResult(21, "Sergio Pérez", "Cadillac", "DNF", 0, 18, "Retired"));
        r10.addResult(new RaceResult(22, "George Russell", "Mercedes", "DNF", 0, 3, "Retired"));
        raceRepo.save(r10);

        Race r11 = race("Hungarian Grand Prix", "Hungaroring",
            LocalDate.of(2026, 7, 26), "Hungary", 11, 70, 4.381,
            "A twisty, low-speed circuit often called 'Monaco without the walls'. Track position is everything.");
        r11.addResult(new RaceResult(1, "Lando Norris", "McLaren", "1:39:56.180", 25, 1, "Finished"));
        r11.addResult(new RaceResult(2, "Max Verstappen", "Red Bull", "+15.080", 18, 4, "Finished"));
        r11.addResult(new RaceResult(3, "Andrea Kimi Antonelli", "Mercedes", "+18.728", 15, 7, "Finished"));
        r11.addResult(new RaceResult(4, "Charles Leclerc", "Ferrari", "+23.840", 12, 2, "Finished"));
        r11.addResult(new RaceResult(5, "Lewis Hamilton", "Ferrari", "+24.540", 10, 5, "Finished"));
        r11.addResult(new RaceResult(6, "Isack Hadjar", "Red Bull", "+55.488", 8, 8, "Finished"));
        r11.addResult(new RaceResult(7, "George Russell", "Mercedes", "+57.503", 6, 6, "Finished"));
        r11.addResult(new RaceResult(8, "Liam Lawson", "Racing Bulls", "+1 lap", 4, 11, "Lapped"));
        r11.addResult(new RaceResult(9, "Nico Hülkenberg", "Audi", "+1 lap", 2, 10, "Lapped"));
        r11.addResult(new RaceResult(10, "Arvid Lindblad", "Racing Bulls", "+1 lap", 1, 9, "Lapped"));
        r11.addResult(new RaceResult(11, "Gabriel Bortoleto", "Audi", "+1 lap", 0, 14, "Lapped"));
        r11.addResult(new RaceResult(12, "Pierre Gasly", "Alpine", "+1 lap", 0, 12, "Lapped"));
        r11.addResult(new RaceResult(13, "Lance Stroll", "Aston Martin", "+1 lap", 0, 20, "Lapped"));
        r11.addResult(new RaceResult(14, "Fernando Alonso", "Aston Martin", "+1 lap", 0, 16, "Lapped"));
        r11.addResult(new RaceResult(15, "Franco Colapinto", "Alpine", "+2 laps", 0, 13, "Lapped"));
        r11.addResult(new RaceResult(16, "Esteban Ocon", "Haas", "+2 laps", 0, 15, "Lapped"));
        r11.addResult(new RaceResult(17, "Alexander Albon", "Williams", "+2 laps", 0, 19, "Lapped"));
        r11.addResult(new RaceResult(18, "Carlos Sainz", "Williams", "+2 laps", 0, 18, "Lapped"));
        r11.addResult(new RaceResult(19, "Oliver Bearman", "Haas", "+2 laps", 0, 17, "Lapped"));
        r11.addResult(new RaceResult(20, "Oscar Piastri", "McLaren", "DNF", 0, 3, "Retired"));
        r11.addResult(new RaceResult(21, "Sergio Pérez", "Cadillac", "DNF", 0, 22, "Retired"));
        r11.addResult(new RaceResult(22, "Valtteri Bottas", "Cadillac", "DNF", 0, 21, "Retired"));
        raceRepo.save(r11);

        Race r12 = race("Dutch Grand Prix", "Circuit Park Zandvoort",
            LocalDate.of(2026, 8, 23), "Netherlands", 12, 72, 4.259,
            "A flowing seaside circuit with two banked corners — one of them, Turn 3, is taken almost flat.");
        r12.addResult(new RaceResult(1, "Lando Norris", "McLaren", "2:04:44.859", 25, 1, "Finished"));
        r12.addResult(new RaceResult(2, "Andrea Kimi Antonelli", "Mercedes", "+11.536", 18, 3, "Finished"));
        r12.addResult(new RaceResult(3, "George Russell", "Mercedes", "+15.906", 15, 2, "Finished"));
        r12.addResult(new RaceResult(4, "Lewis Hamilton", "Ferrari", "+16.755", 12, 5, "Finished"));
        r12.addResult(new RaceResult(5, "Charles Leclerc", "Ferrari", "+17.258", 10, 6, "Finished"));
        r12.addResult(new RaceResult(6, "Oscar Piastri", "McLaren", "+32.332", 8, 4, "Finished"));
        r12.addResult(new RaceResult(7, "Liam Lawson", "Red Bull", "+1:19.915", 6, 8, "Finished"));
        r12.addResult(new RaceResult(8, "Nico Hülkenberg", "Audi", "+1 lap", 4, 13, "Lapped"));
        r12.addResult(new RaceResult(9, "Fernando Alonso", "Aston Martin", "+1 lap", 2, 18, "Lapped"));
        r12.addResult(new RaceResult(10, "Pierre Gasly", "Alpine", "+1 lap", 1, 11, "Lapped"));
        r12.addResult(new RaceResult(11, "Yuki Tsunoda", "Racing Bulls", "+1 lap", 0, 12, "Lapped"));
        r12.addResult(new RaceResult(12, "Arvid Lindblad", "Racing Bulls", "+1 lap", 0, 10, "Lapped"));
        r12.addResult(new RaceResult(13, "Gabriel Bortoleto", "Audi", "+1 lap", 0, 9, "Lapped"));
        r12.addResult(new RaceResult(14, "Franco Colapinto", "Alpine", "+2 laps", 0, 14, "Lapped"));
        r12.addResult(new RaceResult(15, "Sergio Pérez", "Cadillac", "+2 laps", 0, 22, "Lapped"));
        r12.addResult(new RaceResult(16, "Carlos Sainz", "Williams", "+2 laps", 0, 17, "Lapped"));
        r12.addResult(new RaceResult(17, "Alexander Albon", "Williams", "DNF", 0, 16, "Retired"));
        r12.addResult(new RaceResult(18, "Valtteri Bottas", "Cadillac", "DNF", 0, 21, "Retired"));
        r12.addResult(new RaceResult(19, "Esteban Ocon", "Haas", "DNF", 0, 15, "Retired"));
        r12.addResult(new RaceResult(20, "Lance Stroll", "Aston Martin", "DNF", 0, 19, "Retired"));
        r12.addResult(new RaceResult(21, "Oliver Bearman", "Haas", "DNF", 0, 20, "Retired"));
        r12.addResult(new RaceResult(22, "Max Verstappen", "Red Bull", "DNF", 0, 7, "Retired"));
        raceRepo.save(r12);

        Race r13 = race("Italian Grand Prix", "Autodromo Nazionale di Monza",
            LocalDate.of(2026, 9, 6), "Italy", 13, 53, 5.793,
            "The 'Temple of Speed'. Lowest downforce setup of the year and the highest average lap speed.");
        r13.addResult(new RaceResult(1, "Andrea Kimi Antonelli", "Mercedes", "1:51:15.281", 25, 19, "Finished"));
        r13.addResult(new RaceResult(2, "George Russell", "Mercedes", "+3.857", 18, 2, "Finished"));
        r13.addResult(new RaceResult(3, "Max Verstappen", "Red Bull", "+14.718", 15, 5, "Finished"));
        r13.addResult(new RaceResult(4, "Lando Norris", "McLaren", "+19.056", 12, 8, "Finished"));
        r13.addResult(new RaceResult(5, "Oscar Piastri", "McLaren", "+19.253", 10, 6, "Finished"));
        r13.addResult(new RaceResult(6, "Lewis Hamilton", "Ferrari", "+24.655", 8, 4, "Finished"));
        r13.addResult(new RaceResult(7, "Pierre Gasly", "Alpine", "+27.351", 6, 1, "Finished"));
        r13.addResult(new RaceResult(8, "Arvid Lindblad", "Racing Bulls", "+45.136", 4, 9, "Finished"));
        r13.addResult(new RaceResult(9, "Franco Colapinto", "Alpine", "+47.353", 2, 7, "Finished"));
        r13.addResult(new RaceResult(10, "Yuki Tsunoda", "Racing Bulls", "+58.187", 1, 15, "Finished"));
        r13.addResult(new RaceResult(11, "Gabriel Bortoleto", "Audi", "+1:05.187", 0, 10, "Finished"));
        r13.addResult(new RaceResult(12, "Nico Hülkenberg", "Audi", "+1:06.187", 0, 12, "Finished"));
        r13.addResult(new RaceResult(13, "Carlos Sainz", "Williams", "+1:14.117", 0, 13, "Finished"));
        r13.addResult(new RaceResult(14, "Liam Lawson", "Red Bull", "+1:15.609", 0, 22, "Finished"));
        r13.addResult(new RaceResult(15, "Oliver Bearman", "Haas", "+1:18.958", 0, 11, "Finished"));
        r13.addResult(new RaceResult(16, "Esteban Ocon", "Haas", "+1 lap", 0, 14, "Lapped"));
        r13.addResult(new RaceResult(17, "Alexander Albon", "Williams", "+1 lap", 0, 20, "Lapped"));
        r13.addResult(new RaceResult(18, "Sergio Pérez", "Cadillac", "+1 lap", 0, 17, "Lapped"));
        r13.addResult(new RaceResult(19, "Valtteri Bottas", "Cadillac", "+2 laps", 0, 16, "Lapped"));
        r13.addResult(new RaceResult(20, "Lance Stroll", "Aston Martin", "DNF", 0, 18, "Retired"));
        r13.addResult(new RaceResult(21, "Fernando Alonso", "Aston Martin", "DNF", 0, 21, "Retired"));
        r13.addResult(new RaceResult(22, "Charles Leclerc", "Ferrari", "DNF", 0, 3, "Retired"));
        raceRepo.save(r13);

        Race r14 = race("Spanish Grand Prix", "Madring",
            LocalDate.of(2026, 9, 13), "Spain", 14, 57, 5.474,
            "Brand-new for 2026, the Madring is a hybrid street/permanent circuit with a banked final corner near IFEMA.");
        r14.addResult(new RaceResult(1, "Andrea Kimi Antonelli", "Mercedes", "1:34:23.754", 25, 2, "Finished"));
        r14.addResult(new RaceResult(2, "Max Verstappen", "Red Bull", "+4.351", 18, 3, "Finished"));
        r14.addResult(new RaceResult(3, "Lando Norris", "McLaren", "+5.089", 15, 1, "Finished"));
        r14.addResult(new RaceResult(4, "Charles Leclerc", "Ferrari", "+29.116", 12, 5, "Finished"));
        r14.addResult(new RaceResult(5, "George Russell", "Mercedes", "+29.829", 10, 6, "Finished"));
        r14.addResult(new RaceResult(6, "Liam Lawson", "Red Bull", "+1:26.746", 8, 8, "Finished"));
        r14.addResult(new RaceResult(7, "Franco Colapinto", "Alpine", "+1:34.281", 6, 9, "Finished"));
        r14.addResult(new RaceResult(8, "Oscar Piastri", "McLaren", "+1:35.839", 4, 7, "Finished"));
        r14.addResult(new RaceResult(9, "Arvid Lindblad", "Racing Bulls", "+1 lap", 2, 10, "Lapped"));
        r14.addResult(new RaceResult(10, "Nico Hülkenberg", "Audi", "+1 lap", 1, 11, "Lapped"));
        r14.addResult(new RaceResult(11, "Esteban Ocon", "Haas", "+1 lap", 0, 13, "Lapped"));
        r14.addResult(new RaceResult(12, "Pierre Gasly", "Alpine", "+1 lap", 0, 14, "Lapped"));
        r14.addResult(new RaceResult(13, "Gabriel Bortoleto", "Audi", "+1 lap", 0, 12, "Lapped"));
        r14.addResult(new RaceResult(14, "Yuki Tsunoda", "Racing Bulls", "+1 lap", 0, 15, "Lapped"));
        r14.addResult(new RaceResult(15, "Alexander Albon", "Williams", "+1 lap", 0, 16, "Lapped"));
        r14.addResult(new RaceResult(16, "Oliver Bearman", "Haas", "+1 lap", 0, 22, "Lapped"));
        r14.addResult(new RaceResult(17, "Fernando Alonso", "Aston Martin", "+2 laps", 0, 17, "Lapped"));
        r14.addResult(new RaceResult(18, "Valtteri Bottas", "Cadillac", "+3 laps", 0, 19, "Lapped"));
        r14.addResult(new RaceResult(19, "Carlos Sainz", "Williams", "DNF", 0, 20, "Retired"));
        r14.addResult(new RaceResult(20, "Sergio Pérez", "Cadillac", "DNF", 0, 18, "Retired"));
        r14.addResult(new RaceResult(21, "Lance Stroll", "Aston Martin", "DNF", 0, 21, "Retired"));
        r14.addResult(new RaceResult(22, "Lewis Hamilton", "Ferrari", "DNF", 0, 4, "Retired"));
        raceRepo.save(r14);

        Race r15 = race("Azerbaijan Grand Prix", "Baku City Circuit",
            LocalDate.of(2026, 9, 26), "Azerbaijan", 15, 51, 6.003,
            "Mixes a tight, castle-walled old-town section with a 2.2 km flat-out straight along the Caspian Sea.");
        r15.addResult(new RaceResult(1, "George Russell", "Mercedes", "1:38:02.143", 25, 1, "Finished"));
        r15.addResult(new RaceResult(2, "Max Verstappen", "Red Bull", "+0.196", 18, 8, "Finished"));
        r15.addResult(new RaceResult(3, "Isack Hadjar", "Red Bull", "+10.704", 15, 4, "Finished"));
        r15.addResult(new RaceResult(4, "Charles Leclerc", "Ferrari", "+14.136", 12, 2, "Finished"));
        r15.addResult(new RaceResult(5, "Andrea Kimi Antonelli", "Mercedes", "+14.512", 10, 16, "Finished"));
        r15.addResult(new RaceResult(6, "Lewis Hamilton", "Ferrari", "+22.382", 8, 6, "Finished"));
        r15.addResult(new RaceResult(7, "Arvid Lindblad", "Racing Bulls", "+31.159", 6, 15, "Finished"));
        r15.addResult(new RaceResult(8, "Esteban Ocon", "Haas", "+31.189", 4, 13, "Finished"));
        r15.addResult(new RaceResult(9, "Oliver Bearman", "Haas", "+31.929", 2, 10, "Finished"));
        r15.addResult(new RaceResult(10, "Carlos Sainz", "Williams", "+32.416", 1, 14, "Finished"));
        r15.addResult(new RaceResult(11, "Nico Hülkenberg", "Audi", "+33.231", 0, 18, "Finished"));
        r15.addResult(new RaceResult(12, "Liam Lawson", "Racing Bulls", "+34.013", 0, 11, "Finished"));
        r15.addResult(new RaceResult(13, "Oscar Piastri", "McLaren", "+36.401", 0, 3, "Finished"));
        r15.addResult(new RaceResult(14, "Sergio Pérez", "Cadillac", "+41.400", 0, 20, "Finished"));
        r15.addResult(new RaceResult(15, "Gabriel Bortoleto", "Audi", "+44.230", 0, 17, "Finished"));
        r15.addResult(new RaceResult(16, "Valtteri Bottas", "Cadillac", "DNF", 0, 19, "Retired"));
        r15.addResult(new RaceResult(17, "Franco Colapinto", "Alpine", "DNF", 0, 9, "Retired"));
        r15.addResult(new RaceResult(18, "Pierre Gasly", "Alpine", "DNF", 0, 7, "Retired"));
        r15.addResult(new RaceResult(19, "Lando Norris", "McLaren", "DNF", 0, 5, "Retired"));
        r15.addResult(new RaceResult(20, "Alexander Albon", "Williams", "DNF", 0, 12, "Retired"));
        r15.addResult(new RaceResult(21, "Fernando Alonso", "Aston Martin", "DNF", 0, 21, "Retired"));
        r15.addResult(new RaceResult(22, "Lance Stroll", "Aston Martin", "DNF", 0, 22, "Retired"));
        raceRepo.save(r15);

        Race r16 = race("Bahrain Grand Prix in Malaysia", "Sepang International Circuit",
            LocalDate.of(2026, 10, 4), "Malaysia", 16, 56, 5.543,
            "F1 returned to Sepang for the first time since 2017 when the Bahrain round was relocated. Two long straights joined by a wide hairpin, in punishing heat and humidity with the ever-present threat of a tropical downpour.");
        r16.addResult(new RaceResult(1, "Max Verstappen", "Red Bull", "1:47:14.808", 25, 1, "Finished"));
        r16.addResult(new RaceResult(2, "Andrea Kimi Antonelli", "Mercedes", "+2.307", 18, 3, "Finished"));
        r16.addResult(new RaceResult(3, "Lewis Hamilton", "Ferrari", "+4.919", 15, 2, "Finished"));
        r16.addResult(new RaceResult(4, "Charles Leclerc", "Ferrari", "+7.258", 12, 4, "Finished"));
        r16.addResult(new RaceResult(5, "Isack Hadjar", "Red Bull", "+8.571", 10, 8, "Finished"));
        r16.addResult(new RaceResult(6, "Oscar Piastri", "McLaren", "+9.454", 8, 6, "Finished"));
        r16.addResult(new RaceResult(7, "Liam Lawson", "Racing Bulls", "+12.753", 6, 11, "Finished"));
        r16.addResult(new RaceResult(8, "Fernando Alonso", "Aston Martin", "+13.372", 4, 12, "Finished"));
        r16.addResult(new RaceResult(9, "Lando Norris", "McLaren", "+13.993", 2, 5, "Finished"));
        r16.addResult(new RaceResult(10, "Arvid Lindblad", "Racing Bulls", "+15.928", 1, 22, "Finished"));
        r16.addResult(new RaceResult(11, "Nico Hülkenberg", "Audi", "+17.404", 0, 15, "Finished"));
        r16.addResult(new RaceResult(12, "Lance Stroll", "Aston Martin", "+18.052", 0, 14, "Finished"));
        r16.addResult(new RaceResult(13, "Franco Colapinto", "Alpine", "+18.997", 0, 21, "Finished"));
        r16.addResult(new RaceResult(14, "Oliver Bearman", "Haas", "+22.305", 0, 16, "Finished"));
        r16.addResult(new RaceResult(15, "Esteban Ocon", "Haas", "+22.532", 0, 17, "Finished"));
        r16.addResult(new RaceResult(16, "Pierre Gasly", "Alpine", "+23.315", 0, 9, "Finished"));
        r16.addResult(new RaceResult(17, "Carlos Sainz", "Williams", "+25.431", 0, 13, "Finished"));
        r16.addResult(new RaceResult(18, "Gabriel Bortoleto", "Audi", "+28.233", 0, 10, "Finished"));
        r16.addResult(new RaceResult(19, "Sergio Pérez", "Cadillac", "+29.310", 0, 20, "Finished"));
        r16.addResult(new RaceResult(20, "George Russell", "Mercedes", "DNF", 0, 7, "Retired"));
        r16.addResult(new RaceResult(21, "Alexander Albon", "Williams", "DNF", 0, 18, "Retired"));
        r16.addResult(new RaceResult(22, "Valtteri Bottas", "Cadillac", "DNF", 0, 19, "Retired"));
        raceRepo.save(r16);

        Race r17 = race("Singapore Grand Prix", "Marina Bay Street Circuit",
            LocalDate.of(2026, 10, 11), "Singapore", 17, 62, 4.940,
            "A demanding night race under floodlights in tropical humidity. Bumpy, slow, and physically brutal.");
        r17.addResult(new RaceResult(1, "Max Verstappen", "Red Bull", "1:42:00.785", 25, 1, "Finished"));
        r17.addResult(new RaceResult(2, "Charles Leclerc", "Ferrari", "+7.335", 18, 2, "Finished"));
        r17.addResult(new RaceResult(3, "Andrea Kimi Antonelli", "Mercedes", "+24.573", 15, 4, "Finished"));
        r17.addResult(new RaceResult(4, "Lando Norris", "McLaren", "+40.506", 12, 5, "Finished"));
        r17.addResult(new RaceResult(5, "Oscar Piastri", "McLaren", "+49.644", 10, 6, "Finished"));
        r17.addResult(new RaceResult(6, "Lewis Hamilton", "Ferrari", "+53.188", 8, 3, "Finished"));
        r17.addResult(new RaceResult(7, "Liam Lawson", "Racing Bulls", "+1:21.666", 6, 8, "Finished"));
        r17.addResult(new RaceResult(8, "Nico Hülkenberg", "Audi", "+1:23.386", 4, 10, "Finished"));
        r17.addResult(new RaceResult(9, "George Russell", "Mercedes", "+1:24.677", 2, 19, "Finished"));
        r17.addResult(new RaceResult(10, "Isack Hadjar", "Red Bull", "+1:30.862", 1, 22, "Finished"));
        r17.addResult(new RaceResult(11, "Pierre Gasly", "Alpine", "+1 lap", 0, 7, "Lapped"));
        r17.addResult(new RaceResult(12, "Oliver Bearman", "Haas", "+1 lap", 0, 11, "Lapped"));
        r17.addResult(new RaceResult(13, "Esteban Ocon", "Haas", "+1 lap", 0, 12, "Lapped"));
        r17.addResult(new RaceResult(14, "Carlos Sainz", "Williams", "+1 lap", 0, 13, "Lapped"));
        r17.addResult(new RaceResult(15, "Arvid Lindblad", "Racing Bulls", "+1 lap", 0, 9, "Lapped"));
        r17.addResult(new RaceResult(16, "Fernando Alonso", "Aston Martin", "+1 lap", 0, 20, "Lapped"));
        r17.addResult(new RaceResult(17, "Sergio Pérez", "Cadillac", "+2 laps", 0, 17, "Lapped"));
        r17.addResult(new RaceResult(18, "Alexander Albon", "Williams", "DNF", 0, 16, "Retired"));
        r17.addResult(new RaceResult(19, "Valtteri Bottas", "Cadillac", "+3 laps", 0, 18, "Lapped"));
        r17.addResult(new RaceResult(20, "Lance Stroll", "Aston Martin", "DNF", 0, 21, "Retired"));
        r17.addResult(new RaceResult(21, "Franco Colapinto", "Alpine", "DNF", 0, 15, "Retired"));
        r17.addResult(new RaceResult(22, "Gabriel Bortoleto", "Audi", "DNF", 0, 14, "Retired"));
        raceRepo.save(r17);

        Race r18 = race("United States Grand Prix", "Circuit of the Americas",
            LocalDate.of(2026, 10, 25), "USA", 18, 56, 5.513,
            "An 'all-time greatest hits' design — Turn 1 is a steep climb, with sections inspired by Silverstone and Hockenheim.");
        r18.addResult(new RaceResult(1, "Andrea Kimi Antonelli", "Mercedes", "1:35:16.650", 25, 1, "Finished"));
        r18.addResult(new RaceResult(2, "Charles Leclerc", "Ferrari", "+13.078", 18, 4, "Finished"));
        r18.addResult(new RaceResult(3, "Max Verstappen", "Red Bull", "+17.485", 15, 2, "Finished"));
        r18.addResult(new RaceResult(4, "Lewis Hamilton", "Ferrari", "+18.515", 12, 5, "Finished"));
        r18.addResult(new RaceResult(5, "Lando Norris", "McLaren", "+30.521", 10, 8, "Finished"));
        r18.addResult(new RaceResult(6, "Isack Hadjar", "Red Bull", "+34.373", 8, 3, "Finished"));
        r18.addResult(new RaceResult(7, "Oscar Piastri", "McLaren", "+52.674", 6, 7, "Finished"));
        r18.addResult(new RaceResult(8, "George Russell", "Mercedes", "+54.303", 4, 6, "Finished"));
        r18.addResult(new RaceResult(9, "Liam Lawson", "Racing Bulls", "+1:19.183", 2, 9, "Finished"));
        r18.addResult(new RaceResult(10, "Pierre Gasly", "Alpine", "+1:27.516", 1, 10, "Finished"));
        r18.addResult(new RaceResult(11, "Nico Hülkenberg", "Audi", "+1:34.945", 0, 11, "Finished"));
        r18.addResult(new RaceResult(12, "Arvid Lindblad", "Racing Bulls", "+1 lap", 0, 14, "Lapped"));
        r18.addResult(new RaceResult(13, "Gabriel Bortoleto", "Audi", "+1 lap", 0, 21, "Lapped"));
        r18.addResult(new RaceResult(14, "Esteban Ocon", "Haas", "+1 lap", 0, 15, "Lapped"));
        r18.addResult(new RaceResult(15, "Lance Stroll", "Aston Martin", "+1 lap", 0, 22, "Lapped"));
        r18.addResult(new RaceResult(16, "Fernando Alonso", "Aston Martin", "+1 lap", 0, 12, "Lapped"));
        r18.addResult(new RaceResult(17, "Alexander Albon", "Williams", "+1 lap", 0, 17, "Lapped"));
        r18.addResult(new RaceResult(18, "Carlos Sainz", "Williams", "+1 lap", 0, 16, "Lapped"));
        r18.addResult(new RaceResult(19, "Sergio Pérez", "Cadillac", "+1 lap", 0, 18, "Lapped"));
        r18.addResult(new RaceResult(20, "Valtteri Bottas", "Cadillac", "DNF", 0, 19, "Retired"));
        r18.addResult(new RaceResult(21, "Franco Colapinto", "Alpine", "DNF", 0, 20, "Retired"));
        r18.addResult(new RaceResult(22, "Oliver Bearman", "Haas", "DNF", 0, 13, "Retired"));
        raceRepo.save(r18);

        Race r19 = race("Mexico City Grand Prix", "Autódromo Hermanos Rodríguez",
            LocalDate.of(2026, 11, 1), "Mexico", 19, 71, 4.304,
            "Run at 2,250 m altitude — thinner air means less downforce and a unique tuning challenge.");
        r19.addResult(new RaceResult(1, "Max Verstappen", "Red Bull", "2:20:28.772", 25, 5, "Finished"));
        r19.addResult(new RaceResult(2, "Lewis Hamilton", "Ferrari", "+0.799", 18, 1, "Finished"));
        r19.addResult(new RaceResult(3, "Andrea Kimi Antonelli", "Mercedes", "+4.006", 15, 4, "Finished"));
        r19.addResult(new RaceResult(4, "Charles Leclerc", "Ferrari", "+10.707", 12, 3, "Finished"));
        r19.addResult(new RaceResult(5, "Lando Norris", "McLaren", "+11.778", 10, 6, "Finished"));
        r19.addResult(new RaceResult(6, "George Russell", "Mercedes", "+12.263", 8, 2, "Finished"));
        r19.addResult(new RaceResult(7, "Liam Lawson", "Racing Bulls", "+20.899", 6, 22, "Finished"));
        r19.addResult(new RaceResult(8, "Gabriel Bortoleto", "Audi", "+22.041", 4, 13, "Finished"));
        r19.addResult(new RaceResult(9, "Isack Hadjar", "Red Bull", "+22.503", 2, 7, "Finished"));
        r19.addResult(new RaceResult(10, "Ryo Hirakawa", "Haas", "+25.373", 1, 18, "Finished"));
        r19.addResult(new RaceResult(11, "Alexander Albon", "Williams", "+27.562", 0, 16, "Finished"));
        r19.addResult(new RaceResult(12, "Carlos Sainz", "Williams", "+28.638", 0, 15, "Finished"));
        r19.addResult(new RaceResult(13, "Oscar Piastri", "McLaren", "+29.475", 0, 12, "Finished"));
        r19.addResult(new RaceResult(14, "Nico Hülkenberg", "Audi", "+29.977", 0, 10, "Finished"));
        r19.addResult(new RaceResult(15, "Franco Colapinto", "Alpine", "+30.204", 0, 11, "Finished"));
        r19.addResult(new RaceResult(16, "Sergio Pérez", "Cadillac", "+30.695", 0, 20, "Finished"));
        r19.addResult(new RaceResult(17, "Pierre Gasly", "Alpine", "+51.483", 0, 9, "Finished"));
        r19.addResult(new RaceResult(18, "Arvid Lindblad", "Racing Bulls", "DNF", 0, 8, "Retired"));
        r19.addResult(new RaceResult(19, "Oliver Bearman", "Haas", "DNF", 0, 14, "Retired"));
        r19.addResult(new RaceResult(20, "Valtteri Bottas", "Cadillac", "DNF", 0, 21, "Retired"));
        r19.addResult(new RaceResult(21, "Lance Stroll", "Aston Martin", "DNF", 0, 19, "Retired"));
        r19.addResult(new RaceResult(22, "Fernando Alonso", "Aston Martin", "DNF", 0, 17, "Retired"));
        raceRepo.save(r19);

        Race r20 = race("São Paulo Grand Prix", "Autódromo José Carlos Pace",
            LocalDate.of(2026, 11, 8), "Brazil", 20, 71, 4.309,
            "Anti-clockwise, bumpy, and notoriously weather-volatile. Always delivers drama.");
        r20.addResult(new RaceResult(1, "Lando Norris", "McLaren", "1:35:23.504", 25, 1, "Finished"));
        r20.addResult(new RaceResult(2, "Max Verstappen", "Red Bull", "+14.602", 18, 21, "Finished"));
        r20.addResult(new RaceResult(3, "Isack Hadjar", "Red Bull", "+24.485", 15, 5, "Finished"));
        r20.addResult(new RaceResult(4, "George Russell", "Mercedes", "+33.991", 12, 7, "Finished"));
        r20.addResult(new RaceResult(5, "Andrea Kimi Antonelli", "Mercedes", "+41.017", 10, 2, "Finished"));
        r20.addResult(new RaceResult(6, "Oscar Piastri", "McLaren", "+56.475", 8, 10, "Finished"));
        r20.addResult(new RaceResult(7, "Liam Lawson", "Racing Bulls", "+1:15.402", 6, 3, "Finished"));
        r20.addResult(new RaceResult(8, "Charles Leclerc", "Ferrari", "+1:18.586", 4, 14, "Finished"));
        r20.addResult(new RaceResult(9, "Lewis Hamilton", "Ferrari", "+1 lap", 2, 20, "Lapped"));
        r20.addResult(new RaceResult(10, "Nico Hülkenberg", "Audi", "+1 lap", 1, 4, "Lapped"));
        r20.addResult(new RaceResult(11, "Arvid Lindblad", "Racing Bulls", "+1 lap", 0, 18, "Lapped"));
        r20.addResult(new RaceResult(12, "Fernando Alonso", "Aston Martin", "+1 lap", 0, 8, "Lapped"));
        r20.addResult(new RaceResult(13, "Franco Colapinto", "Alpine", "+1 lap", 0, 13, "Lapped"));
        r20.addResult(new RaceResult(14, "Pierre Gasly", "Alpine", "+1 lap", 0, 15, "Lapped"));
        r20.addResult(new RaceResult(15, "Alexander Albon", "Williams", "+1 lap", 0, 9, "Lapped"));
        r20.addResult(new RaceResult(16, "Gabriel Bortoleto", "Audi", "+1 lap", 0, 19, "Lapped"));
        r20.addResult(new RaceResult(17, "Oliver Bearman", "Haas", "+1 lap", 0, 6, "Lapped"));
        r20.addResult(new RaceResult(18, "Sergio Pérez", "Cadillac", "+2 laps", 0, 22, "Lapped"));
        r20.addResult(new RaceResult(19, "Carlos Sainz", "Williams", "+2 laps", 0, 12, "Lapped"));
        r20.addResult(new RaceResult(20, "Rafael Câmara", "Haas", "+2 laps", 0, 11, "Lapped"));
        r20.addResult(new RaceResult(21, "Lance Stroll", "Aston Martin", "DNF", 0, 16, "Retired"));
        r20.addResult(new RaceResult(22, "Valtteri Bottas", "Cadillac", "DNS", 0, 17, "Did not start"));
        raceRepo.save(r20);

        Race r21 = race("Las Vegas Grand Prix", "Las Vegas Strip Street Circuit",
            LocalDate.of(2026, 11, 22), "USA", 21, 50, 6.201,
            "Night race down the Vegas Strip. Long straights make it one of the highest top-speed tracks on the calendar.");
        r21.addResult(new RaceResult(1, "Max Verstappen", "Red Bull", "1:27:39.624", 25, 1, "Finished"));
        r21.addResult(new RaceResult(2, "Lando Norris", "McLaren", "+0.639", 18, 3, "Finished"));
        r21.addResult(new RaceResult(3, "Oscar Piastri", "McLaren", "+1.529", 15, 17, "Finished"));
        r21.addResult(new RaceResult(4, "Andrea Kimi Antonelli", "Mercedes", "+2.574", 12, 6, "Finished"));
        r21.addResult(new RaceResult(5, "Pierre Gasly", "Alpine", "+2.927", 10, 8, "Finished"));
        r21.addResult(new RaceResult(6, "Franco Colapinto", "Alpine", "+7.955", 8, 9, "Finished"));
        r21.addResult(new RaceResult(7, "Lewis Hamilton", "Ferrari", "+12.795", 6, 11, "Finished"));
        r21.addResult(new RaceResult(8, "Carlos Sainz", "Williams", "+12.938", 4, 20, "Finished"));
        r21.addResult(new RaceResult(9, "George Russell", "Mercedes", "+13.192", 2, 2, "Finished"));
        r21.addResult(new RaceResult(10, "Charles Leclerc", "Ferrari", "+17.554", 1, 10, "Finished"));
        r21.addResult(new RaceResult(11, "Nico Hülkenberg", "Audi", "+22.720", 0, 12, "Finished"));
        r21.addResult(new RaceResult(12, "Gabriel Bortoleto", "Audi", "+28.602", 0, 13, "Finished"));
        r21.addResult(new RaceResult(13, "Oliver Bearman", "Haas", "+28.843", 0, 22, "Finished"));
        r21.addResult(new RaceResult(14, "Liam Lawson", "Racing Bulls", "+36.588", 0, 7, "Finished"));
        r21.addResult(new RaceResult(15, "Isack Hadjar", "Red Bull", "+46.488", 0, 4, "Finished"));
        r21.addResult(new RaceResult(16, "Rafael Câmara", "Haas", "+47.814", 0, 15, "Finished"));
        r21.addResult(new RaceResult(17, "Lance Stroll", "Aston Martin", "+1:08.353", 0, 21, "Finished"));
        r21.addResult(new RaceResult(18, "Valtteri Bottas", "Cadillac", "+1:11.673", 0, 19, "Finished"));
        r21.addResult(new RaceResult(19, "Fernando Alonso", "Aston Martin", "DNF", 0, 18, "Retired"));
        r21.addResult(new RaceResult(20, "Arvid Lindblad", "Racing Bulls", "DNF", 0, 5, "Retired"));
        r21.addResult(new RaceResult(21, "Sergio Pérez", "Cadillac", "DNF", 0, 16, "Retired"));
        r21.addResult(new RaceResult(22, "Alexander Albon", "Williams", "DNS", 0, 14, "Did not start"));
        raceRepo.save(r21);

        Race r22 = race("Qatar Grand Prix", "Losail International Circuit",
            LocalDate.of(2026, 11, 29), "Qatar", 22, 57, 5.419,
            "Fast, flowing medium- and high-speed corners under floodlights. High tyre stress on the long sweepers.");
        r22.addResult(new RaceResult(1, "Andrea Kimi Antonelli", "Mercedes", "1:23:58.209", 25, 2, "Finished"));
        r22.addResult(new RaceResult(2, "George Russell", "Mercedes", "+31.476", 18, 1, "Finished"));
        r22.addResult(new RaceResult(3, "Oscar Piastri", "McLaren", "+33.017", 15, 4, "Finished"));
        r22.addResult(new RaceResult(4, "Max Verstappen", "Red Bull", "+34.254", 12, 6, "Finished"));
        r22.addResult(new RaceResult(5, "Lando Norris", "McLaren", "+39.131", 10, 3, "Finished"));
        r22.addResult(new RaceResult(6, "Lewis Hamilton", "Ferrari", "+57.518", 8, 9, "Finished"));
        r22.addResult(new RaceResult(7, "Charles Leclerc", "Ferrari", "+58.001", 6, 7, "Finished"));
        r22.addResult(new RaceResult(8, "Isack Hadjar", "Red Bull", "+59.323", 4, 5, "Finished"));
        r22.addResult(new RaceResult(9, "Liam Lawson", "Racing Bulls", "+1 lap", 2, 10, "Lapped"));
        r22.addResult(new RaceResult(10, "Gabriel Bortoleto", "Audi", "+1 lap", 1, 13, "Lapped"));
        r22.addResult(new RaceResult(11, "Oliver Bearman", "Haas", "+1 lap", 0, 11, "Lapped"));
        r22.addResult(new RaceResult(12, "Nico Hülkenberg", "Audi", "+1 lap", 0, 15, "Lapped"));
        r22.addResult(new RaceResult(13, "Franco Colapinto", "Alpine", "+1 lap", 0, 14, "Lapped"));
        r22.addResult(new RaceResult(14, "Pierre Gasly", "Alpine", "+1 lap", 0, 12, "Lapped"));
        r22.addResult(new RaceResult(15, "Carlos Sainz", "Williams", "+1 lap", 0, 16, "Lapped"));
        r22.addResult(new RaceResult(16, "Rafael Câmara", "Haas", "+1 lap", 0, 18, "Lapped"));
        r22.addResult(new RaceResult(17, "Alexander Albon", "Williams", "+2 laps", 0, 17, "Lapped"));
        r22.addResult(new RaceResult(18, "Sergio Pérez", "Cadillac", "+2 laps", 0, 22, "Lapped"));
        r22.addResult(new RaceResult(19, "Valtteri Bottas", "Cadillac", "+3 laps", 0, 21, "Lapped"));
        r22.addResult(new RaceResult(20, "Fernando Alonso", "Aston Martin", "DNF", 0, 19, "Retired"));
        r22.addResult(new RaceResult(21, "Lance Stroll", "Aston Martin", "DNF", 0, 20, "Retired"));
        r22.addResult(new RaceResult(22, "Arvid Lindblad", "Racing Bulls", "DNF", 0, 8, "Retired"));
        raceRepo.save(r22);

        Race r23 = race("Abu Dhabi Grand Prix", "Yas Marina Circuit",
            LocalDate.of(2026, 12, 6), "UAE", 23, 58, 5.281,
            "The season finale at Yas Island. Day-to-dusk twilight race ending under the marina's lights.");
        r23.addResult(new RaceResult(1, "Max Verstappen", "Red Bull", "1:27:36.635", 25, 4, "Finished"));
        r23.addResult(new RaceResult(2, "Oscar Piastri", "McLaren", "+1.672", 18, 5, "Finished"));
        r23.addResult(new RaceResult(3, "Andrea Kimi Antonelli", "Mercedes", "+2.315", 15, 2, "Finished"));
        r23.addResult(new RaceResult(4, "George Russell", "Mercedes", "+9.533", 12, 3, "Finished"));
        r23.addResult(new RaceResult(5, "Lando Norris", "McLaren", "+13.790", 10, 7, "Finished"));
        r23.addResult(new RaceResult(6, "Lewis Hamilton", "Ferrari", "+15.802", 8, 6, "Finished"));
        r23.addResult(new RaceResult(7, "Charles Leclerc", "Ferrari", "+17.050", 6, 8, "Finished"));
        r23.addResult(new RaceResult(8, "Isack Hadjar", "Red Bull", "+23.772", 4, 1, "Finished"));
        r23.addResult(new RaceResult(9, "Pierre Gasly", "Alpine", "+1:14.443", 2, 11, "Finished"));
        r23.addResult(new RaceResult(10, "Oliver Bearman", "Haas", "+1:23.174", 1, 14, "Finished"));
        r23.addResult(new RaceResult(11, "Franco Colapinto", "Alpine", "+1:25.366", 0, 13, "Finished"));
        r23.addResult(new RaceResult(12, "Nico Hülkenberg", "Audi", "+1:26.310", 0, 12, "Finished"));
        r23.addResult(new RaceResult(13, "Liam Lawson", "Racing Bulls", "+1:26.852", 0, 10, "Finished"));
        r23.addResult(new RaceResult(14, "Carlos Sainz", "Williams", "+1 lap", 0, 15, "Lapped"));
        r23.addResult(new RaceResult(15, "Rafael Câmara", "Haas", "+1 lap", 0, 18, "Lapped"));
        r23.addResult(new RaceResult(16, "Fernando Alonso", "Aston Martin", "+1 lap", 0, 19, "Lapped"));
        r23.addResult(new RaceResult(17, "Alexander Albon", "Williams", "+1 lap", 0, 17, "Lapped"));
        r23.addResult(new RaceResult(18, "Lance Stroll", "Aston Martin", "+1 lap", 0, 20, "Lapped"));
        r23.addResult(new RaceResult(19, "Sergio Pérez", "Cadillac", "+2 laps", 0, 22, "Lapped"));
        r23.addResult(new RaceResult(20, "Gabriel Bortoleto", "Audi", "DNF", 0, 16, "Retired"));
        r23.addResult(new RaceResult(21, "Valtteri Bottas", "Cadillac", "DNF", 0, 21, "Retired"));
        r23.addResult(new RaceResult(22, "Arvid Lindblad", "Racing Bulls", "DNF", 0, 9, "Retired"));
        raceRepo.save(r23);
    }

    private void seedNews() {
        newsRepo.save(new News(
            "'This is just the beginning' – Antonelli collects F1 title trophy",
            "Kimi Antonelli and Mercedes were officially crowned the 2026 Formula 1 World Champions as they collected their trophies at the FIA Awards in Shanghai.",
            LocalDateTime.of(2026, 12, 13, 14, 3),
            "https://www.formula1.com/en/latest/article/this-is-just-the-beginning-antonelli-reflects-on-historic-title-triumph-as-he-receives-world-championship-trophy-at-fia-awards.2Rs13ay4pwKZsEFtaO7ndg",
            "https://media.formula1.com/image/upload/t_16by9Centre/f_auto/q_auto/v1797087279/trackside-images/2026/FIA_Awards_2026/2309504004.jpg"
        ));
        newsRepo.save(new News(
            "The 5 teams who could win the 2027 F1 title",
            "We take a look at which teams are most likely to be celebrating winning the team title in 2027.",
            LocalDateTime.of(2026, 12, 13, 10, 36),
            "https://www.formula1.com/en/latest/article/the-5-teams-who-are-most-likely-to-win-the-2027-constructors-championship-title.tCHovqkk5X6NNEOPvB0ae",
            "https://media.formula1.com/image/upload/t_16by9North/f_auto/q_auto/v1794176312/trackside-images/2026/F1_Grand_Prix_of_Brazil/2304186169.jpg"
        ));
        newsRepo.save(new News(
            "What struck me most about Antonelli just hours after his title win",
            "F1 TV analyst and IndyCar race winner James Hinchcliffe sat down to interview Kimi Antonelli just a few hours after he clinched the World Championship in Mexico City.",
            LocalDateTime.of(2026, 12, 12, 11, 46),
            "https://www.formula1.com/en/latest/article/what-struck-me-most-about-antonelli-just-hours-after-his-title-win.3PwmGB6DhR6u66YYzB1gjf",
            "https://media.formula1.com/image/upload/t_16by9Centre/f_auto/q_auto/v1793619964/fom-website/2026/Mexico/GettyImages-2303048687.jpg"
        ));
        newsRepo.save(new News(
            "Verdict delivered in McLaren’s Abu Dhabi Right of Review bid",
            "The stewards have reached their decision over McLaren’s Right of Review petition from the 2026 Abu Dhabi Grand Prix",
            LocalDateTime.of(2026, 12, 12, 9, 58),
            "https://www.formula1.com/en/latest/article/verdict-delivered-in-mclarens-abu-dhabi-gp-right-of-review-appeal.6r0ThGGpqTxJRqON9i8biD",
            "https://media.formula1.com/image/upload/t_16by9South/f_auto/q_auto/v1797068669/fom-website/2026/Abu%20Dhabi/GettyImages-2306858042.jpg"
        ));
        newsRepo.save(new News(
            "McLaren sells future 2027 Formula 1 car at auction for over $9m",
            "McLaren have sold one of their 2027 Formula 1 cars for more than $9m at auction, despite the car not yet being built. We look back at some of the most expensive F1 cars ever sold.",
            LocalDateTime.of(2026, 12, 11, 16, 46),
            "https://www.formula1.com/en/latest/article/the-most-expensive-f1-cars-ever-sold-at-auction-as-mclarens-2027-challenger-fetches-over-9m.2ticQwHBEha3sE4AfNJFgy",
            "https://media.formula1.com/image/upload/f_auto/q_auto/v1797002251/fom-website/2026/Lifestyle/ADHOC/McLaren%20MCL41.jpg"
        ));
        newsRepo.save(new News(
            "Inside the operation to photograph an F1 season finale",
            "Getty Images’ Chief Photographer for Formula 1, Clive Rose, reveals the remarkable coordination required to capture the action and celebrations at the Abu Dhabi Grand Prix.",
            LocalDateTime.of(2026, 12, 11, 15, 3),
            "https://www.formula1.com/en/latest/article/time-and-distance-is-everything-inside-the-huge-operation-to-photograph-f1s-season-finale.5QF7QKql0NZlJgiT4T7Q8I",
            "https://media.formula1.com/image/upload/t_16by9North/f_auto/q_auto/v1796999846/fom-website/2026/Lifestyle/ADHOC/GettyImages-2250534290.jpg"
        ));
        newsRepo.save(new News(
            "Norris has been a great Champion – and doubtless will be again",
            "F1 Hall of Fame journalist David Tremayne on how Norris has matured this year after clinching the title in 2025.",
            LocalDateTime.of(2026, 12, 11, 10, 46),
            "https://www.formula1.com/en/latest/article/norris-has-been-a-great-world-champion-and-doubtless-will-be-again.3DMoGPdniAM5EwSMYzF548",
            "https://media.formula1.com/image/upload/t_16by9Centre/f_auto/q_auto/v1794165228/fom-website/2026/Sao%20Paulo%20(Brazil)/GettyImages-2304161426.jpg"
        ));
        newsRepo.save(new News(
            "V8 power unit framework approved by FIA for 2030",
            "The FIA’s World Motor Sport Council (WMSC) has approved the framework for F1’s 2030 power unit regulations, which will include a return to V8 engines.",
            LocalDateTime.of(2026, 12, 11, 9, 28),
            "https://www.formula1.com/en/latest/article/v8-power-unit-framework-approved-by-fia-for-2030.5sLuRsAlpez9ili2KgTaQo",
            "https://media.formula1.com/image/upload/t_16by9South/f_auto/q_auto/v1796980345/fom-website/2026/Miscellaneous/GettyImages-2280340096.jpg"
        ));
        newsRepo.save(new News(
            "Why Aston Martin turned to Wheatley",
            "Aston Martin have appointed Jonathan Wheatley as Team Principal, allowing Adrian Newey to focus on his technical responsibilities. Lawrence Barretto explains why they have made another leadership change following a difficult season.",
            LocalDateTime.of(2026, 12, 10, 16, 48),
            "https://www.formula1.com/en/latest/article/analysis-why-aston-martin-have-turned-to-jonathan-wheatley-as-their-new-team-principal.6ENO6oDX38R0REYHJJOzoN",
            "https://media.formula1.com/image/upload/t_16by9North/f_auto/q_auto/v1747297542/trackside-images/2025/F1_Grand_Prix_of_Emilia_Romagna___Previews/2215183416.jpg"
        ));
        newsRepo.save(new News(
            "Aston Martin announce Wheatley as new Team Principal",
            "Jonathan Wheatley is joining Aston Martin as their new Team Principal, with the Silverstone-based outfit making another round of managerial changes after the 2026 season.",
            LocalDateTime.of(2026, 12, 10, 16, 47),
            "https://www.formula1.com/en/latest/article/aston-martin-announce-wheatley-as-new-team-principal-in-managerial-reshuffle.6H2o0obz0nexXWW5aSGsZV",
            "https://media.formula1.com/image/upload/t_16by9North/f_auto/q_auto/v1796920368/fom-website/2026/Aston%20Martin/jonathan%20wheatley%20aston%20martin%20team%20principal.jpg"
        ));
        newsRepo.save(new News(
            "The highs and lows of Williams’ season",
            "Carlos Sainz and Alex Albon faced a challenging season in 2026, with Williams slipping backwards to a final position of P9.",
            LocalDateTime.of(2026, 12, 10, 11, 13),
            "https://www.formula1.com/en/latest/article/sainz-picks-out-highlight-of-williams-long-tough-year-as-albon-reflects-on-mentally-demanding-season.2kUTguKuzULbByCPKdfBHc",
            "https://media.formula1.com/image/upload/t_16by9Centre/f_auto/q_auto/v1796829623/fom-website/2026/Las%20Vegas/GettyImages-2305955669.jpg"
        ));
        newsRepo.save(new News(
            "Why Mercedes tested their own ‘Macarena’ wing in Abu Dhabi",
            "In Abu Dhabi last week, Mercedes tried out their own version of the ‘Macarena’ rear wing in FP1. It wasn’t raced and there was a never a plan to do so. Rather it was a proof-of-concept part on which to gather data, ready for use on the 2027 car. Third driver Fred Vesti ran the wing and reported it worked well.",
            LocalDateTime.of(2026, 12, 10, 9, 20),
            "https://www.formula1.com/en/latest/article/tech-weekly-why-mercedes-tested-but-didnt-race-their-own-macarena-rear-wing-in-abu-dhabi.18Z7M8MXpSmhDqRLaGKFtn",
            "https://media.formula1.com/image/upload/t_16by9North/f_auto/q_auto/v1796827601/fom-website/2026/Technical/GettyImages-2308792578.jpg"
        ));
        newsRepo.save(new News(
            "F1 The Show – Tickets now on sale for 2027 season launch in Milan",
            "Tickets for F1 The Show, which will feature all 22 drivers and 11 teams in a Milan extravaganza, are now on general sale.",
            LocalDateTime.of(2026, 12, 10, 0, 0),
            "https://www.formula1.com/en/latest/article/f1-the-show-ticket-sale-date-confirmed-for-2027-season-launch-in-milan.70oBli3fXCMXrEFYpC2Qb8",
            "https://media.formula1.com/image/upload/t_16by9Centre/f_auto/q_auto/v1796718711/fom-website/campaign/support-f1/F1%20The%20Show/F1%20Live%20Milan%20Driver%20CLEAN%201.jpg"
        ));
        newsRepo.save(new News(
            "The 5 drivers who could win the 2027 F1 title",
            "We take a look at the Red Bull, Mercedes, McLaren and Ferrari stars who are most likely to take home the 2027 World Championship title.",
            LocalDateTime.of(2026, 12, 9, 15, 23),
            "https://www.formula1.com/en/latest/article/the-5-drivers-who-are-most-likely-to-win-the-2027-drivers-championship-title.BBvUisfb8HFKFWhVIDk20",
            "https://media.formula1.com/image/upload/t_16by9South/f_auto/q_auto/v1796557245/fom-website/2026/Abu%20Dhabi/GettyImages-2308510929.jpg"
        ));
    }

    private void seedVideos() {
        String base = "https://www.formula1.com";
        int i = 0;
        videoRepo.save(new Video(
            "The story of the 2026 F1 season",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/5e8ca3ef-a647-42fc-a142-7b0a0e5f34c4/e1c25528-af53-4403-a6d6-6e6619964c97/864x486/match/image.jpg",
            base + "/en/video/the-story-of-the-2026-f1-season.1884303582792542160",
            "Season Review", ++i));
        videoRepo.save(new Video(
            "F1 Drivers react to their 2026 predictions",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/a982c222-c1ec-46e0-baae-7f4680e72f15/e2df5544-d008-4ef2-826f-e99d321a0841/864x486/match/image.jpg",
            base + "/en/video/f1-drivers-react-to-their-2026-predictions.1884219424776846864",
            "Driver Reactions", ++i));
        videoRepo.save(new Video(
            "Max Verstappen & GP's Final Grand Prix Together Through The Radio!",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/b97c7e67-d521-48c6-95d4-5929ccc166b8/de814f15-3c2c-4093-b1d9-48173dc15974/864x486/match/image.jpg",
            base + "/en/video/max-verstappen-gp-s-final-grand-prix-together-through-the-radio.1884119857279390837",
            "Team Radio", ++i));
        videoRepo.save(new Video(
            "‘I didn’t like that it was dragged out’ – Lawson on contract | F1 Beyond The Grid",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/0d300a65-a010-4a97-97cf-0b5b03cfe0de/314bc753-5b03-4f24-b534-a7a2625edda4/864x486/match/image.jpg",
            base + "/en/video/i-didn-t-like-that-it-was-dragged-out-lawson-on-contract-f1-beyond-the-grid.1884116534296813182",
            "Podcast", ++i));
        videoRepo.save(new Video(
            "The Cooldown Room - Campos Racing: F2 Teams' Champions",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/263bc196-0cfb-4f69-806a-51d9cb09b988/0d58df38-efe4-4bc6-9f1d-b4e1f68e72ec/864x486/match/image.jpg",
            base + "/en/video/the-cooldown-room-campos-racing-f2-teams-champions.1884113068323478018",
            "Cooldown Room", ++i));
        videoRepo.save(new Video(
            "Jolyon Palmer's Analysis: Max's mighty moves in Abu Dhabi",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/63d8d458-8f6e-495f-8377-ddb89f4fc5b0/cb9f9905-aaaf-46db-80f7-9e906fb24111/864x486/match/image.jpg",
            base + "/en/video/jolyon-palmer-s-analysis-max-s-mighty-moves-in-abu-dhabi.1884022384812835726",
            "Race Analysis", ++i));
        videoRepo.save(new Video(
            "Top 10 Onboard Moments: 2026 Abu Dhabi Grand Prix",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/a7dbb08a-d359-4c2b-85da-4bb1ae01b118/a20802ff-c538-4389-be75-5534a0d17186/864x486/match/image.jpg",
            base + "/en/video/top-10-onboard-moments-2026-abu-dhabi-grand-prix.1884009972364510627",
            "Onboards", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: Best race start onboards",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/b161deca-a6a6-4274-b44b-a82a11bff7c0/de799dbb-8ab3-43dc-b34b-0c3fd1ccf2f2/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-best-race-start-onboards.1883936980226757129",
            "Onboards", ++i));
        videoRepo.save(new Video(
            "Radio Rewind: 2026 Abu Dhabi Grand Prix",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/a8922b97-1038-48dd-bc8e-d361c230bef7/a9aaa488-b0ce-4c3a-9e58-b47438971cc2/864x486/match/image.jpg",
            base + "/en/video/radio-rewind-2026-abu-dhabi-grand-prix.1883926932891110742",
            "Team Radio", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: Russell and Hadjar fight it out for P5",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/03255815-0e5b-4375-8887-a3bec55886e6/997c6b98-58aa-4017-96c6-1f9560655f3f/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-russell-and-hadjar-fight-it-out-for-p5.1883857648331489153",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: The key overtaking moves in Verstappen’s charge to victory",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/cc9bf84f-04be-4116-816b-fdfe6d4b2e07/804086db-6803-4af2-9f2a-78caf3370458/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-the-key-overtaking-moves-in-verstappen-s-charge-to-victory.1883853692503031695",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: Bortoleto retires from the race",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/448dc7c5-113d-4186-98e8-23ace85ce76f/aa89eccc-f3e2-4130-9bde-b2c999be1035/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-bortoleto-retires-from-the-race.1883914636938710353",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "DHL Fastest Pit Stop Award - 2026 Abu Dhabi Grand Prix",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/a7cf5484-141b-4e10-b757-933e1ea820c5/750939d1-689d-4047-bec4-261a0b8b3ba9/864x486/match/image.jpg",
            base + "/en/video/dhl-fastest-pit-stop-award-2026-abu-dhabi-grand-prix.1883854639650312945",
            "Awards", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: Lindblad out on Lap 1 after clash with Gasly",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/1e00b457-f8d3-48ff-b182-19a200582923/aeb29440-2def-4ad1-bfda-a7badbf00d90/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-lindblad-out-on-lap-1-after-clash-with-gasly.1883853866812167290",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: Il Volo perform Nessun Dorma to celebrate Antonelli’s title success",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/5a87a254-f0c0-4a3a-820d-07a0384869c1/d06b7a7e-b979-4e01-983b-acc34d6a81bc/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-il-volo-perform-nessun-dorma-to-celebrate-antonelli-s-title-success.1883845524033479777",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: Verstappen in tears after victory in season finale",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/0c2136a1-b65b-46be-b62a-ed5d54297c45/acf4fdfe-3cc3-41fc-9af8-e06465d71857/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-verstappen-in-tears-after-victory-in-season-finale.1883839975837385342",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: GP signs off after ‘fairytale’ in last race with Verstappen",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/d2f0d182-425e-4e49-aa48-46b4a7d3f884/5056278f-2752-4f5a-9bd5-94325bfc571e/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-gp-signs-off-after-fairytale-in-last-race-with-verstappen.1883842095823175772",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: Antonelli and Verstappen fight it out for P3",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/d31f2309-d40a-449b-8e27-8e6429a6f1cd/d51bf2c9-9aef-4ac1-b04d-459061de6d6d/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-antonelli-and-verstappen-fight-it-out-for-p3.1883841326762722735",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "DHL Fastest Lap Award – 2026 Abu Dhabi Grand Prix",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/d82bbff1-9073-45d3-9abf-ba98033b9c70/b6f9f68a-9492-4ed2-a8f2-3534eef0cd83/864x486/match/image.jpg",
            base + "/en/video/dhl-fastest-lap-award-2026-abu-dhabi-grand-prix.1883854283369675802",
            "Awards", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: Every driver's over the line team radio",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/84e0a688-8a4a-48bb-a110-45c73d512053/8ef16810-8537-4a49-9bd6-5f8e7d77fe78/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-every-driver-s-over-the-line-team-radio.1883849359350780431",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: The key moment that earned Norris and McLaren a costly penalty",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/0a42152d-05f1-4b25-94ec-bed46b5e4062/c3357a50-4665-458c-aa33-466f1c06224b/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-the-key-moment-that-earned-norris-and-mclaren-a-costly-penalty.1883844875414630262",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "Verstappen: Victory in last race with engineer Gianpiero Lambiase ‘the perfect ending’",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/1f4fcf72-9d19-42b8-bbdb-dbda795370a6/9d016de2-b66a-427a-9f9d-de085d45695d/864x486/match/image.jpg",
            base + "/en/video/verstappen-victory-in-last-race-with-engineer-gianpiero-lambiase-the-perfect-ending.1883841811890829968",
            "Post-Race", ++i));
        videoRepo.save(new Video(
            "P2 Piastri: ‘I would have loved to have hung on to the win’",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/c579d4f7-52d4-4efb-ad54-5031d9d70aac/5f8a3961-e2cf-466e-815e-9bcf676b2bee/864x486/match/image.jpg",
            base + "/en/video/p2-piastri-i-would-have-loved-to-have-hung-on-to-the-win.1883840732673156388",
            "Post-Race", ++i));
        videoRepo.save(new Video(
            "Antonelli: P3 in Abu Dhabi ‘a bittersweet end because I think the victory was possible’",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/ff3a5ebf-8b7d-4728-adf5-07c0476ce78b/fed0192b-d6f2-44fa-bcdb-d0f404301269/864x486/match/image.jpg",
            base + "/en/video/antonelli-p3-in-abu-dhabi-a-bittersweet-end-because-i-think-the-victory-was-possible.1883840478214079751",
            "Post-Race", ++i));
        videoRepo.save(new Video(
            "Norris on his crucial battle with Russell for P4 in Abu Dhabi: ‘It was tough but fair’",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/a0941230-5818-410d-9ee0-2058a0496eb4/733737e1-1986-4d3c-bb26-566bfa51cd86/864x486/match/image.jpg",
            base + "/en/video/norris-on-his-crucial-battle-with-russell-for-p4-in-abu-dhabi-it-was-tough-but-fair.1883838683744147156",
            "Post-Race", ++i));
        videoRepo.save(new Video(
            "Russell on his tough 2026 season: ‘I’m glad it’s just come to an end’",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/cba88514-e78a-4f6d-b685-7420f15171d5/6f1f216d-9aad-4c6b-a6c1-e56f236ffc73/864x486/match/image.jpg",
            base + "/en/video/russell-on-his-tough-2026-season-i-m-glad-it-s-just-come-to-an-end.1883842621600281349",
            "Post-Race", ++i));
        videoRepo.save(new Video(
            "2026 Abu Dhabi Grand Prix: Verstappen crosses the line to take victory in the season finale",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/92a7346b-ae45-489b-a190-2a294bd0a63c/948311a8-ad09-4b29-ae4f-7144d09497e4/864x486/match/image.jpg",
            base + "/en/video/2026-abu-dhabi-grand-prix-verstappen-crosses-the-line-to-take-victory-in-the-season-finale.1883840704309421906",
            "Race Moments", ++i));
        videoRepo.save(new Video(
            "Race Highlights: 2026 Abu Dhabi Grand Prix",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/5ff92413-7b14-44a0-9025-1e3d2ceea9e4/31bbf7a7-b891-470d-bac4-50172dcc7650/864x486/match/image.jpg",
            base + "/en/video/race-highlights-2026-abu-dhabi-grand-prix.1883840687922328321",
            "Highlights", ++i));
        videoRepo.save(new Video(
            "Qualifying Highlights: 2026 Abu Dhabi Grand Prix",
            "https://d2n9h2wits23hf.cloudfront.net/image/v1/static/6057949432001/07a984b1-d96e-40a4-b55c-f7845531b30e/0fc860bd-aa25-480c-8090-7e4176b65757/864x486/match/image.jpg",
            base + "/en/video/qualifying-highlights-2026-abu-dhabi-grand-prix.1883751356358576933",
            "Highlights", ++i));
    }
}
