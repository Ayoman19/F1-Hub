package com.example.sehja.model;

import java.time.LocalDate;

/**
 * One calendar entry for any season. 2026 entries come from the database, 2027 from the
 * published calendar, and every other year from Jolpica. {@code link} points at the race
 * detail page on this site (/race/{id} for 2026, /race/{year}/{round} otherwise).
 */
public record ScheduledRace(Long id, int round, String name, String circuit, String country,
                            LocalDate date, String winner, String winnerTeam,
                            String link, String circuitId) {}
