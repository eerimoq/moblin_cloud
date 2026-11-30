use ratatui::Frame;
use ratatui::layout::Rect;
use ratatui::style::{Color, Stylize};
use ratatui::text::{Line, Span};
use ratatui::widgets::Paragraph;

use crate::app::Monitor;
use crate::controls::{TALLY_PRESETS, shown_tally};
use crate::layout::Leaf;
use crate::ui::{ACCENT, MUTED};

use super::note;

const BUTTON: u16 = 11;

fn color([red, green, blue]: [u8; 3]) -> Color {
    Color::Rgb(red, green, blue)
}

pub fn draw(frame: &mut Frame, area: Rect, monitor: &Monitor, leaf: &Leaf) {
    let Some(page) = &monitor.page else {
        return note(frame, area, "Loading…");
    };
    if page.remote_control == "none" {
        return note(
            frame,
            area,
            "The streamer has not let you use the remote control.",
        );
    }
    if page.devices.is_empty() {
        return note(frame, area, "The streamer has no Moblin devices yet.");
    }
    let focused = monitor.focus == Some(leaf.id);
    let selected = monitor.selected_of(leaf.id);
    let name_width = page
        .devices
        .iter()
        .map(|device| device.name.chars().count())
        .max()
        .unwrap_or_default()
        .min(16);
    let mut lines = Vec::new();
    let mut hits = monitor.hits.borrow_mut();
    for (row, device) in page.devices.iter().enumerate() {
        let y = area.y + row as u16;
        if y >= area.bottom() {
            break;
        }
        let shown = device.tally.as_ref().and_then(shown_tally);
        let name: String = device.name.chars().take(name_width).collect();
        let mut spans = vec![
            " ".into(),
            if device.connected {
                "● ".fg(ACCENT)
            } else {
                "○ ".fg(MUTED)
            },
            format!("{name:<name_width$} ").into(),
        ];
        let mut x = area.x + 4 + name_width as u16;
        for (column, (message, background, foreground)) in TALLY_PRESETS.iter().enumerate() {
            let index = row * TALLY_PRESETS.len() + column;
            let (left, right) = if focused && index == selected {
                ("›", "‹")
            } else {
                (" ", " ")
            };
            let label = format!("{message:^9}");
            let label: Span = if shown == Some(column) {
                label.fg(color(*foreground)).bg(color(*background)).bold()
            } else if device.connected {
                label.fg(color(*background))
            } else {
                label.fg(MUTED)
            };
            spans.extend([left.fg(ACCENT).bold(), label, right.fg(ACCENT).bold()]);
            spans.push(" ".into());
            let rect = Rect::new(x, y, BUTTON, 1).intersection(area);
            if !rect.is_empty() {
                hits.buttons.push((leaf.id, rect, index));
            }
            x += BUTTON + 1;
        }
        lines.push(Line::from(spans));
    }
    if page.remote_control != "control" {
        lines.push(Line::default());
        lines.push(Line::from(
            " The streamer has not let you control Moblin.".fg(MUTED),
        ));
    }
    frame.render_widget(Paragraph::new(lines), area);
}
