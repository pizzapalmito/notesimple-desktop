"""NoteSimple’s dark workspace."""

STYLE = """
QWidget {background: #1c1f24; color:#d6dbe5; font: 13px 'Segoe UI';}
QMainWindow, QMenuBar, QToolBar {background:#191c21;}
QMenuBar {padding:4px 10px; }
QMenuBar::item {padding:5px 10px; border-radius:4px;}
QMenuBar::item:selected,QMenu::item:selected {background:#304261; color:white;}
QMenu {border:1px solid #434955;padding:5px;}
QMenu::item {padding:6px 32px 6px 20px;}
QMenu::separator {height:1px;background:#414650;margin:5px;}
QToolBar {padding:5px 10px;border:0;border-bottom:1px solid #353a43;spacing:4px;}
QToolBar::separator {background:#353b44;width:1px;margin:5px 6px;}
QToolButton,QPushButton {border:1px solid transparent;border-radius:5px; padding:5px 8px;}
QPushButton {background:#282d35;border-color:#373d48;}
QToolButton {padding:6px;}
QToolButton#section {text-align:left;color:#e4e9f3;font-weight:600;padding:6px 3px;}
QToolButton:hover,QPushButton:hover {background:#323946;}
QToolButton:pressed,QPushButton:pressed {background:#151920;}
QToolButton:checked {color:#8cc7ff;background:#1d3b5a;}
QToolButton#section:checked {background:transparent;}
QToolButton#section:hover {background:#2a3038;}
QPushButton:disabled,QToolButton:disabled {color:#646d7d;}
QLabel#heading {color:#eef3fa;font-size:13px;font-weight:600;padding:10px 0 3px;}
QLabel#title {font-weight:600;color:#c9d3e2;padding:3px 13px;}
QLabel#status {font-size:12px;color:#a9b6c8;padding:0 10px;}
QLineEdit,QDoubleSpinBox,QComboBox,QPlainTextEdit,QListWidget {border:1px solid #393e49;border-radius:5px;background:#15181d;padding:5px;selection-background-color:#216ac1;}
QLineEdit:focus,QDoubleSpinBox:focus,QComboBox:focus {border:1px solid #4c9aff;}
QLineEdit#inline {color:white;font-size:14px;background:#171e2a;border:2px solid #379cff;}
QComboBox QAbstractItemView {background:#252a32;selection-background-color:#2c527d;}
QCheckBox {padding:3px 0;spacing:8px;}
QTabWidget::pane,QScrollArea {border:0;}
QTabBar::tab {background:#1c1f24;padding:9px 15px;color:#aeb8c8;border-bottom:2px solid transparent;}
QTabBar::tab:selected {background:#222c39;color:#87c1ff;border-bottom:2px solid #439af8;}
QTabBar::tab:hover {background:#2a313c;}
QSplitter::handle {background:#353940;width:1px;}
QScrollBar:vertical {width:9px;background:#1c1f24;}
QScrollBar::handle:vertical {background:#414855;min-height:24px;border-radius:4px;}
QScrollBar::add-line:vertical,QScrollBar::sub-line:vertical {height:0;}
QScrollBar::add-page:vertical,QScrollBar::sub-page:vertical {background:transparent;}
QListWidget::item {padding:6px;border-radius:4px;}
QListWidget::item:selected {background:#2c496d;}
"""
