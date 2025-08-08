import DayEntry from "../models/DayEntry.js";
import Target from "../models/Target.js";

// Mock calendar data for demo/fallback mode
const generateMockCalendarData = (month, year) => {
  const calendarData = {};
  const today = new Date();
  const daysInMonth = new Date(year, month, 0).getDate();

  for (let day = 1; day <= Math.min(daysInMonth, today.getDate() + 5); day++) {
    const date = new Date(year, month - 1, day);
    const dateKey = date.toISOString().split("T")[0];

    calendarData[dateKey] = {
      date: dateKey,
      completed: Math.floor(Math.random() * 3) + 1,
      total: 3,
      targets: [
        {
          id: "1",
          title: "Write 500 words",
          description: "Creative writing practice",
          completed: Math.random() > 0.3,
          category: "Creative",
          type: "daily",
          streak: Math.floor(Math.random() * 10) + 1,
        },
        {
          id: "2",
          title: "Exercise 30 minutes",
          description: "Morning workout routine",
          completed: Math.random() > 0.4,
          category: "Health",
          type: "daily",
          streak: Math.floor(Math.random() * 15) + 1,
        },
        {
          id: "3",
          title: "Read for 1 hour",
          description: "Daily reading habit",
          completed: Math.random() > 0.2,
          category: "Learning",
          type: "daily",
          streak: Math.floor(Math.random() * 8) + 1,
        },
      ],
      mood: ["excellent", "good", "okay"][Math.floor(Math.random() * 3)],
      highlights: day % 3 === 0 ? ["Great productive day!", "Achieved flow state"] : [],
    };
  }

  return calendarData;
};

export const handleGetCalendarData = async (req, res) => {
  try {
    const userId = req.user?.id || req.userId;

    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const month = parseInt(req.query.month) || new Date().getMonth() + 1;
    const year = parseInt(req.query.year) || new Date().getFullYear();

    // Use fallback data for demo users
    if (req.isDemo) {
      console.log("📅 Using fallback calendar data for demo user");
      return res.json(generateMockCalendarData(month, year));
    }
    const month = parseInt(req.query.month);
    const year = parseInt(req.query.year);

    let startDate, endDate;

    if (month && year) {
      startDate = new Date(year, month - 1, 1);
      endDate = new Date(year, month, 0);
      endDate.setHours(23, 59, 59, 999);
    } else {
      // Default to current month
      const now = new Date();
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
      endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      endDate.setHours(23, 59, 59, 999);
    }

    // Get all day entries for the month
    const dayEntries = await DayEntry.find({
      userId,
      date: { $gte: startDate, $lte: endDate },
    }).sort({ date: 1 });

    // Convert to the format expected by frontend
    const calendarData = {};

    for (const entry of dayEntries) {
      const dateKey = entry.date.toISOString().split("T")[0];

      // Get targets for this day to populate the targets array
      const dayStart = new Date(entry.date);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(entry.date);
      dayEnd.setHours(23, 59, 59, 999);

      const targets = await Target.find({
        userId,
        date: { $gte: dayStart, $lte: dayEnd },
      }).populate("goalId");

      const formattedTargets = targets.map((target) => ({
        id: target._id.toString(),
        title: target.title,
        description: target.description,
        completed: target.completed,
        category: target.goalId?.category || "General",
        type: target.type,
        streak: target.streak,
      }));

      calendarData[dateKey] = {
        date: dateKey,
        completed: entry.completed,
        total: entry.total,
        targets: formattedTargets,
        reflection: entry.reflection,
        mood: entry.mood,
        highlights: entry.highlights,
      };
    }

    // Also get days that have targets but no day entry
    const allTargets = await Target.find({
      userId,
      date: { $gte: startDate, $lte: endDate },
    }).populate("goalId");

    // Group targets by date
    const targetsByDate = {};
    allTargets.forEach((target) => {
      const dateKey = target.date.toISOString().split("T")[0];
      if (!targetsByDate[dateKey]) {
        targetsByDate[dateKey] = [];
      }
      targetsByDate[dateKey].push(target);
    });

    // Add calendar entries for dates with targets but no day entry
    Object.keys(targetsByDate).forEach((dateKey) => {
      if (!calendarData[dateKey]) {
        const dayTargets = targetsByDate[dateKey];
        const completed = dayTargets.filter((t) => t.completed).length;
        const total = dayTargets.length;

        calendarData[dateKey] = {
          date: dateKey,
          completed,
          total,
          targets: dayTargets.map((target) => ({
            id: target._id.toString(),
            title: target.title,
            description: target.description,
            completed: target.completed,
            category: target.goalId?.category || "General",
            type: target.type,
            streak: target.streak,
          })),
          reflection: "",
          mood: undefined,
          highlights: [],
        };
      }
    });

    res.json(calendarData);
  } catch (error) {
    console.error("Calendar data error:", error);
    res.status(500).json({ error: "Failed to load calendar data" });
  }
};

export const handleGetDayData = async (req, res) => {
  try {
    const { date } = req.params;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const dayDate = new Date(date);

    // Try to find existing day entry
    let dayEntry = await DayEntry.findOne({ userId, date: dayDate });

    // If no day entry exists, create one from targets
    if (!dayEntry) {
      const dayStart = new Date(dayDate);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(dayDate);
      dayEnd.setHours(23, 59, 59, 999);

      const targets = await Target.find({
        userId,
        date: { $gte: dayStart, $lte: dayEnd },
      }).populate("goalId");

      if (targets.length > 0) {
        const completed = targets.filter((t) => t.completed).length;
        const total = targets.length;

        dayEntry = new DayEntry({
          date: dayDate,
          userId,
          completed,
          total,
          targets: targets.map((target) => ({
            id: target._id,
            title: target.title,
            description: target.description,
            completed: target.completed,
            category: target.goalId?.category || "General",
            type: target.type,
            streak: target.streak,
          })),
        });

        await dayEntry.save();
      } else {
        return res.status(404).json({ error: "Day data not found" });
      }
    }

    res.json({
      date: dayEntry.date.toISOString().split("T")[0],
      completed: dayEntry.completed,
      total: dayEntry.total,
      targets: dayEntry.targets,
      reflection: dayEntry.reflection,
      mood: dayEntry.mood,
      highlights: dayEntry.highlights,
    });
  } catch (error) {
    console.error("Day data error:", error);
    res.status(500).json({ error: "Failed to load day data" });
  }
};

export const handleSaveReflection = async (req, res) => {
  try {
    const { date } = req.params;
    const { reflection } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (!reflection) {
      return res.status(400).json({ error: "Reflection is required" });
    }

    const dayDate = new Date(date);

    let dayEntry = await DayEntry.findOne({ userId, date: dayDate });

    if (!dayEntry) {
      // Create new day entry
      dayEntry = new DayEntry({
        date: dayDate,
        userId,
        reflection,
        completed: 0,
        total: 0,
        targets: [],
      });
    } else {
      dayEntry.reflection = reflection;
    }

    await dayEntry.save();

    res.json({
      date: dayEntry.date.toISOString().split("T")[0],
      completed: dayEntry.completed,
      total: dayEntry.total,
      targets: dayEntry.targets,
      reflection: dayEntry.reflection,
      mood: dayEntry.mood,
      highlights: dayEntry.highlights,
    });
  } catch (error) {
    console.error("Save reflection error:", error);
    res.status(500).json({ error: "Failed to save reflection" });
  }
};

export const handleUpdateMood = async (req, res) => {
  try {
    const { date } = req.params;
    const { mood } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (!mood) {
      return res.status(400).json({ error: "Mood is required" });
    }

    const dayDate = new Date(date);

    let dayEntry = await DayEntry.findOne({ userId, date: dayDate });

    if (!dayEntry) {
      dayEntry = new DayEntry({
        date: dayDate,
        userId,
        mood,
        completed: 0,
        total: 0,
        targets: [],
      });
    } else {
      dayEntry.mood = mood;
    }

    await dayEntry.save();

    res.json({
      date: dayEntry.date.toISOString().split("T")[0],
      completed: dayEntry.completed,
      total: dayEntry.total,
      targets: dayEntry.targets,
      reflection: dayEntry.reflection,
      mood: dayEntry.mood,
      highlights: dayEntry.highlights,
    });
  } catch (error) {
    console.error("Update mood error:", error);
    res.status(500).json({ error: "Failed to update mood" });
  }
};

export const handleAddHighlight = async (req, res) => {
  try {
    const { date } = req.params;
    const { highlight } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (!highlight) {
      return res.status(400).json({ error: "Highlight is required" });
    }

    const dayDate = new Date(date);

    let dayEntry = await DayEntry.findOne({ userId, date: dayDate });

    if (!dayEntry) {
      dayEntry = new DayEntry({
        date: dayDate,
        userId,
        highlights: [highlight],
        completed: 0,
        total: 0,
        targets: [],
      });
    } else {
      if (!dayEntry.highlights) {
        dayEntry.highlights = [];
      }
      dayEntry.highlights.push(highlight);
    }

    await dayEntry.save();

    res.json({
      date: dayEntry.date.toISOString().split("T")[0],
      completed: dayEntry.completed,
      total: dayEntry.total,
      targets: dayEntry.targets,
      reflection: dayEntry.reflection,
      mood: dayEntry.mood,
      highlights: dayEntry.highlights,
    });
  } catch (error) {
    console.error("Add highlight error:", error);
    res.status(500).json({ error: "Failed to add highlight" });
  }
};
