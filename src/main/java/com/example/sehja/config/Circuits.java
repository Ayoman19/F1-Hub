package com.example.sehja.config;

import java.util.Map;

/**
 * Track info for circuits on the modern calendar, keyed by Jolpica circuitId. Used by the race
 * pages for seasons outside the database; anything not listed falls back to Wikipedia.
 */
public final class Circuits {

    public record Info(String layoutUrl, Integer laps, Double lengthKm, String description) {}

    private Circuits() {}

    public static Info get(String circuitId) {
        return circuitId == null ? null : INFO.get(circuitId);
    }

    private static String track(String slug) {
        return trackFor(2026, slug);
    }

    private static String track2027(String slug) {
        return trackFor(2027, slug);
    }

    private static String trackFor(int year, String slug) {
        return "https://media.formula1.com/image/upload/c_fit,h_704/q_auto/v1740000001/common/f1/" + year + "/track/" + year + "track" + slug + "detailed.webp";
    }

    private static final Map<String, Info> INFO = Map.ofEntries(
        // F1's 2026/2027 Sakhir map has a solid white background; the 2025 one is transparent like the rest
        Map.entry("bahrain"      , new Info(trackFor(2025, "sakhir"), 57, 5.412,
            "Floodlit desert circuit at Sakhir. Heavy braking zones into Turns 1, 4 and 10 and an abrasive surface make it one of the hardest tracks of the year on rear tyres.")),
        Map.entry("jeddah"       , new Info(track("jeddah"), 50, 6.174,
            "The fastest street circuit in F1: a flowing, walled blast along the Red Sea corniche with average speeds over 250 km/h and very little margin for error.")),
        Map.entry("portimao"     , new Info(null, 66, 4.653,
            "A rollercoaster of a circuit in the Algarve hills, famous for its blind crests and steep elevation changes. Returns to the calendar for 2027.")),
        Map.entry("istanbul"     , new Info(track2027("istanbul"), 58, 5.338,
            "Anti-clockwise and hilly, home to the legendary quadruple-apex Turn 8 — one of the most demanding corners in F1. Back on the calendar for 2027.")),
        Map.entry("albert_park"  , new Info(track("melbourne"), 58, 5.278,
            "The traditional season opener winds through Melbourne's Albert Park. Mostly fast, with technical chicanes by the lake.")),
        Map.entry("shanghai"     , new Info(track("shanghai"), 56, 5.451,
            "The 'snail-shell' Turn 1-3 sequence is the signature, opening into one of F1's longest straights down the back.")),
        Map.entry("suzuka"       , new Info(track("suzuka"), 53, 5.807,
            "Suzuka's figure-eight layout features the legendary 130R and the high-speed Esses — a driver favourite.")),
        Map.entry("miami"        , new Info(track("miami"), 57, 5.412,
            "A modern street-style circuit threading around the Hard Rock Stadium, mixing high-speed straights with technical infield sections.")),
        Map.entry("villeneuve"   , new Info(track("montreal"), 70, 4.361,
            "Built on Île Notre-Dame, this stop-start layout is famous for the 'Wall of Champions' at the final chicane.")),
        Map.entry("monaco"       , new Info(track("montecarlo"), 78, 3.337,
            "The crown jewel — narrow streets, no run-off, and qualifying that effectively decides the race.")),
        Map.entry("catalunya"    , new Info(track("catalunya"), 66, 4.657,
            "The pre-season testing benchmark. Long sweepers in sector one punish any aerodynamic weakness.")),
        Map.entry("red_bull_ring", new Info(track("spielberg"), 71, 4.318,
            "Short, sharp, and set in the Styrian mountains. Only ten corners but plenty of elevation.")),
        Map.entry("silverstone"  , new Info(track("silverstone"), 52, 5.891,
            "F1's spiritual home. Maggotts–Becketts–Chapel is one of the most demanding corner sequences on the calendar.")),
        Map.entry("spa"          , new Info(track("spafrancorchamps"), 44, 7.004,
            "The longest lap of the year, snaking through the Ardennes forest. Eau Rouge into Raidillon is iconic.")),
        Map.entry("hungaroring"  , new Info(track("hungaroring"), 70, 4.381,
            "A twisty, low-speed circuit often called 'Monaco without the walls'. Track position is everything.")),
        Map.entry("zandvoort"    , new Info(track("zandvoort"), 72, 4.259,
            "A flowing seaside circuit with two banked corners — one of them, Turn 3, is taken almost flat.")),
        Map.entry("monza"        , new Info(track("monza"), 53, 5.793,
            "The 'Temple of Speed'. Lowest downforce setup of the year and the highest average lap speed.")),
        Map.entry("madring"      , new Info(track("madring"), 57, 5.474,
            "Brand-new for 2026, the Madring is a hybrid street/permanent circuit with a banked final corner near IFEMA.")),
        Map.entry("baku"         , new Info(track("baku"), 51, 6.003,
            "Mixes a tight, castle-walled old-town section with a 2.2 km flat-out straight along the Caspian Sea.")),
        Map.entry("sepang"       , new Info(track("kualalumpur"), 56, 5.543,
            "Hermann Tilke's original modern-era design outside Kuala Lumpur. Two long straights joined by a wide hairpin, in punishing heat and humidity with the ever-present threat of a tropical downpour.")),
        Map.entry("marina_bay"   , new Info(track("singapore"), 62, 4.940,
            "A demanding night race under floodlights in tropical humidity. Bumpy, slow, and physically brutal.")),
        Map.entry("americas"     , new Info(track("austin"), 56, 5.513,
            "An 'all-time greatest hits' design — Turn 1 is a steep climb, with sections inspired by Silverstone and Hockenheim.")),
        Map.entry("rodriguez"    , new Info(track("mexicocity"), 71, 4.304,
            "Run at 2,250 m altitude — thinner air means less downforce and a unique tuning challenge.")),
        Map.entry("interlagos"   , new Info(track("interlagos"), 71, 4.309,
            "Anti-clockwise, bumpy, and notoriously weather-volatile. Always delivers drama.")),
        Map.entry("vegas"        , new Info(track("lasvegas"), 50, 6.201,
            "Night race down the Vegas Strip. Long straights make it one of the highest top-speed tracks on the calendar.")),
        Map.entry("losail"       , new Info(track("lusail"), 57, 5.419,
            "Fast, flowing medium- and high-speed corners under floodlights. High tyre stress on the long sweepers.")),
        Map.entry("yas_marina"   , new Info(track("yasmarina"), 58, 5.281,
            "The season finale at Yas Island. Day-to-dusk twilight race ending under the marina's lights."))

    );
}
