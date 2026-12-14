package com.example.sehja.controller;

import com.example.sehja.model.ScheduledRace;
import com.example.sehja.service.ScheduleService;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/schedule")
@CrossOrigin(origins = "*")
public class ScheduleController {
    private final ScheduleService scheduleService;

    public ScheduleController(ScheduleService scheduleService) {
        this.scheduleService = scheduleService;
    }

    /** Calendar for {@code year}; without it, the season that's current or coming up next. */
    @GetMapping
    public List<ScheduledRace> getSchedule(@RequestParam(name = "year", required = false) Integer year) {
        return scheduleService.forYear(year == null ? scheduleService.defaultYear() : year);
    }
}
