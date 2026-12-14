#!/usr/bin/env python3
"""Small GTK/WebKit window for the Pulse Flatpak."""

import sys
from urllib.parse import urlparse

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gtk, WebKit2  # noqa: E402

WINDOWS = []


def is_local(uri):
    try:
        host = urlparse(uri).hostname
    except ValueError:
        return False
    return host in ("127.0.0.1", "localhost")


def make_view(uri):
    view = WebKit2.WebView()
    view.get_settings().set_enable_javascript(True)
    view.load_uri(uri)
    view.connect("decide-policy", on_decide)
    return view


def article_window(uri):
    window = Gtk.Window(title="Pulse — article")
    window.set_default_size(1100, 860)
    window.add(make_view(uri))
    window.show_all()
    WINDOWS.append(window)

    def closed(_window):
        if window in WINDOWS:
            WINDOWS.remove(window)

    window.connect("destroy", closed)


def on_decide(_view, decision, kind):
    try:
        action = decision.get_navigation_action()
        uri = action.get_request().get_uri() or ""
    except Exception:
        return False

    if kind == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION:
        if uri and not is_local(uri):
            decision.ignore()
            article_window(uri)
            return True
        return False

    if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION and not is_local(uri):
        if action.get_navigation_type() in (
            WebKit2.NavigationType.LINK_CLICKED,
            WebKit2.NavigationType.FORM_SUBMITTED,
        ):
            decision.ignore()
            article_window(uri)
            return True
    return False


def main():
    if len(sys.argv) < 2:
        print("Pulse URL is missing", file=sys.stderr)
        return 2
    window = Gtk.Window(title="Pulse News")
    window.set_default_size(1280, 900)
    window.add(make_view(sys.argv[1]))
    window.connect("destroy", Gtk.main_quit)
    window.show_all()
    Gtk.main()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
