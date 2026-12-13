
#include "mainwindow.h"
#include "ui_mainwindow.h"

#include <QWidget>
#include <QStyle>
#include <QAction>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QUrlQuery>
#include <QSet>
#include <QPainter>
#include <QPainterPath>
#include <QIcon>
#include <QPolygonF>
#include <QSizePolicy>
#include <QDialog>
#include <QDialogButtonBox>
#include <QFormLayout>
#include <QMenu>
#include <QInputDialog>
#include <QListWidget>
#include <QMap>
#include <QBuffer>
#include <QVBoxLayout>
#include <QHBoxLayout>
#include <QPushButton>
#include <QLabel>
#include <QLineEdit>
#include <QTableWidget>
#include <QHeaderView>
#include <QSlider>
#include <QFileDialog>
#include <QFileInfo>
#include <QMediaPlayer>
#include <QAudioOutput>
#include <QMediaMetaData>
#include <QMessageBox>
#include <QUrl>
#include <QFile>
#include <QDir>
#include <QJsonDocument>
#include <QJsonArray>
#include <QJsonObject>
#include <QStandardPaths>
#include <QSaveFile>
#include <QDesktopServices>

#include <QDirIterator>
#include <QRandomGenerator>
#include <QImage>
#include <QPixmap>
#include <QTimer>
#include <QSettings>
#include <QApplication>
#include <algorithm>
#include <vector>
#include <memory>

// Draw transport icons directly, independent of Windows emoji fonts.
static QIcon transportIcon(const QString &name, const QColor &color)
{
    QPixmap pix(48,48); pix.fill(Qt::transparent);
    QPainter p(&pix); p.setRenderHint(QPainter::Antialiasing); p.scale(2,2);
    p.setPen(QPen(color, 1.8, Qt::SolidLine, Qt::RoundCap, Qt::RoundJoin));
    auto line = [&](qreal x,qreal y,qreal a,qreal b){p.drawLine(QPointF(x,y),QPointF(a,b));};
    auto triangle = [&](qreal x,qreal y,qreal a,qreal b,qreal c,qreal d){
        p.save(); p.setPen(Qt::NoPen); p.setBrush(color);
        p.drawPolygon(QPolygonF{QPointF(x,y),QPointF(a,b),QPointF(c,d)}); p.restore();
    };
    if(name=="play") triangle(8,4,20,12,8,20);
    else if(name=="pause") {p.fillRect(QRectF(7,5,4,14),color);p.fillRect(QRectF(14,5,4,14),color);}
    else if(name=="next") {triangle(5,5,17,12,5,19);line(19,5,19,19);}
    else if(name=="previous") {triangle(19,5,7,12,19,19);line(5,5,5,19);}
    else if(name=="shuffle") {line(3,6,7,6);line(7,6,17,18);line(17,18,21,18);line(18,15,21,18);line(18,21,21,18);line(3,18,7,18);line(7,18,10,14);line(14,10,17,6);line(17,6,21,6);line(18,3,21,6);line(18,9,21,6);}
    else if(name=="repeat") {line(4,10,4,6);line(4,6,20,6);line(17,3,20,6);line(17,9,20,6);line(20,14,20,18);line(20,18,4,18);line(7,15,4,18);line(7,21,4,18);}
    else if(name=="heart") {QPainterPath h;h.moveTo(12,20);h.cubicTo(9,17,3,13,3,8);h.cubicTo(3,2,10,2,12,7);h.cubicTo(14,2,21,2,21,8);h.cubicTo(21,13,15,17,12,20);h.closeSubpath();if(color==QColor("#1DB954"))p.setBrush(color);p.drawPath(h);}
    else if(name=="volume") {line(3,9,7,9);line(7,9,12,5);line(12,5,12,19);line(12,19,7,15);line(7,15,3,15);line(3,15,3,9);p.drawArc(QRectF(8,6,12,12),-60*16,120*16);p.drawArc(QRectF(6,2,20,20),-55*16,110*16);}
    return QIcon(pix);
}

// Upgraded version of your original Song struct
struct Song {
    QString title;
    QString artist;
    int seconds = 0;
    int plays = 0;
    QString filePath;
    QString album;
    QString customCover;
    QString cachedCover;
    bool manualInfo = false;
    bool liked = false;
};

static QImage songCover(const Song &song) {
    return QImage::fromData(QByteArray::fromBase64((song.customCover.isEmpty()?song.cachedCover:song.customCover).toLatin1()));
}
static QString encodeCover(const QImage &img) {
    if(img.isNull()) return {};
    QByteArray bytes; QBuffer buffer(&bytes); buffer.open(QIODevice::WriteOnly);
    if(!img.scaled(384,384,Qt::KeepAspectRatio,Qt::SmoothTransformation).save(&buffer,"JPEG",85)) return {};
    return QString::fromLatin1(bytes.toBase64());
}
static QImage embeddedCover(const QMediaMetaData &md) {
    QImage img=md.value(QMediaMetaData::CoverArtImage).value<QImage>();
    if(img.isNull()) img=md.value(QMediaMetaData::ThumbnailImage).value<QImage>();
    return img;
}
struct Library {
    std::vector<Song> songs;
    int currentIndex = -1;
    bool counted = false;
};

QString libraryFilePath()
{
    QString folder = QStandardPaths::writableLocation(
        QStandardPaths::GenericDataLocation
        );

    folder += "/PlaylistManager";
    QDir().mkpath(folder);

    return folder + "/library.json";
}

bool saveLibrary(const Library &library)
{
    QJsonArray songs;

    for (const Song &song : library.songs) {

        QJsonObject object;

        object["title"] = song.title;
        object["artist"] = song.artist;
        object["seconds"] = song.seconds;
        object["plays"] = song.plays;
        object["filePath"] = song.filePath;
        object["album"] = song.album;
        object["customCover"] = song.customCover;
        object["cachedCover"] = song.cachedCover;
        object["manualInfo"] = song.manualInfo;
        object["liked"] = song.liked;

        songs.append(object);
    }

    QSaveFile file(libraryFilePath());

    if (!file.open(QIODevice::WriteOnly))
        return false;

    QByteArray data = QJsonDocument(songs).toJson();

    if (file.write(data) != data.size())
        return false;

    return file.commit();
}

bool loadLibrary(Library &library)
{
    QString path = libraryFilePath();
    if (!QFile::exists(path)) {
        QString legacy = QStandardPaths::writableLocation(QStandardPaths::AppLocalDataLocation) + "/library.json";
        if (QFile::exists(legacy)) path = legacy;
    }
    QFile file(path);

    if (!file.exists())
        return true;

    if (!file.open(QIODevice::ReadOnly))
        return false;

    QJsonParseError error;

    QJsonDocument document =
        QJsonDocument::fromJson(file.readAll(), &error);

    if (error.error != QJsonParseError::NoError ||
        !document.isArray())
        return false;

    std::vector<Song> loadedSongs;

    for (const QJsonValue &value : document.array()) {

        if (!value.isObject())
            return false;

        QJsonObject object = value.toObject();

        Song song;

        song.title = object["title"].toString();
        song.artist = object["artist"].toString();
        song.seconds = object["seconds"].toInt();
        song.plays = object["plays"].toInt();
        song.filePath = object["filePath"].toString();
        song.album = object["album"].toString();
        song.customCover = object["customCover"].toString();
        song.cachedCover = object["cachedCover"].toString();
        song.manualInfo = object["manualInfo"].toBool();
        song.liked = object["liked"].toBool();

        if (song.filePath.isEmpty())
            return false;

        loadedSongs.push_back(song);
    }

    library.songs = loadedSongs;

    return true;
}


QString formatTime(qint64 seconds)
{
    return QString("%1:%2")
    .arg(seconds / 60)
        .arg(seconds % 60, 2, 10, QChar('0'));
}

MainWindow::MainWindow(QWidget *parent)
    : QMainWindow(parent)
    , ui(new Ui::MainWindow)
{
    ui->setupUi(this);

    setWindowTitle("Playlist Manager");
    resize(1100, 700);

    auto library = std::make_shared<Library>();
    bool libraryLoaded = loadLibrary(*library);

    if (!libraryLoaded) {
        QMessageBox::warning(
            this,
            "Library Error",
            "Could not load the saved music library. "
            "Automatic saving is disabled for this session."
            );
    }

    // Audio engine
    QMediaPlayer *player = new QMediaPlayer(this);
    QAudioOutput *audio = new QAudioOutput(this);

    player->setAudioOutput(audio);
    audio->setVolume(0.75);

    // Main interface
    QWidget *central = new QWidget(this);
    setCentralWidget(central);

    QVBoxLayout *mainLayout = new QVBoxLayout(central);
    QHBoxLayout *contentLayout = new QHBoxLayout();

    // Sidebar
    QWidget *sidebar = new QWidget();
    sidebar->setObjectName("sidebar");
    sidebar->setFixedWidth(240);
    mainLayout->setContentsMargins(8,8,8,8);
    contentLayout->setSpacing(8);

    QVBoxLayout *sidebarLayout = new QVBoxLayout(sidebar);

    QLabel *logo = new QLabel("Playlist Manager");
    logo->setStyleSheet(
        "font-size: 20px; font-weight: bold; color: #1DB954;"
        );

    QPushButton *libraryButton = new QPushButton("Your Library");
    QPushButton *importButton = new QPushButton("+ Import Music");
    QPushButton *folderButton = new QPushButton("Import Folder");
    QPushButton *removeButton = new QPushButton("Remove Selected");
    QPushButton *statsButton = new QPushButton("Statistics");

    sidebarLayout->setContentsMargins(12,16,12,12);
    sidebarLayout->setSpacing(5);
    sidebarLayout->addWidget(logo);
    sidebarLayout->addSpacing(12);
    auto settingsButton = new QPushButton("Settings", sidebar);
    auto storageButton = new QPushButton("Library Storage", sidebar);
    libraryButton->setParent(sidebar);
    statsButton->setParent(sidebar);
    for (auto *button : {libraryButton, statsButton, storageButton}) button->hide();
    auto settingsMenu = new QMenu(settingsButton);
    settingsMenu->addAction("Statistics", statsButton, &QPushButton::click);
    settingsMenu->addAction("Library Storage", storageButton, &QPushButton::click);
    settingsButton->setMenu(settingsMenu);
    sidebarLayout->addWidget(settingsButton);
    sidebarLayout->addStretch();

    // Library panel
    QWidget *libraryPanel = new QWidget();
    QVBoxLayout *libraryLayout = new QVBoxLayout(libraryPanel);
    libraryPanel->setObjectName("libraryPanel");
    libraryLayout->setContentsMargins(18,18,18,8);
    libraryLayout->setSpacing(10);

    QLabel *heading = new QLabel("Your Library");
    heading->setStyleSheet(
        "font-size: 32px; font-weight: bold;"
        );

    QLabel *songCount = new QLabel("0 songs");

    QLineEdit *searchBar = new QLineEdit();
    searchBar->setPlaceholderText("Search songs or artists...");

    QTableWidget *songTable = new QTableWidget(0, 5);

    songTable->setHorizontalHeaderLabels({
        "#", "Title", "Artist", "Duration", "Plays"
    });

    songTable->horizontalHeader()->setSectionResizeMode(
        QHeaderView::Stretch
        );

    songTable->horizontalHeader()->setSectionResizeMode(
        0, QHeaderView::ResizeToContents
        );

    songTable->horizontalHeader()->setSectionResizeMode(1, QHeaderView::Stretch);
    songTable->horizontalHeader()->setSectionResizeMode(2, QHeaderView::Interactive);
    songTable->setColumnWidth(2, 180);
    for (int col : {3,4}) { songTable->horizontalHeader()->setSectionResizeMode(col, QHeaderView::Fixed); songTable->setColumnWidth(col, 85); }
    songTable->verticalHeader()->hide();
    songTable->setShowGrid(false);

    songTable->setSelectionBehavior(
        QAbstractItemView::SelectRows
        );

    songTable->setSelectionMode(
        QAbstractItemView::SingleSelection
        );

    songTable->setEditTriggers(
        QAbstractItemView::NoEditTriggers
        );

    auto header = new QHBoxLayout();
    header->addWidget(heading, 1);
    auto importMenuButton = new QPushButton("+ Import");
    auto importMenu = new QMenu(importMenuButton);
    for (auto *button : {importButton, folderButton, removeButton}) { button->setParent(libraryPanel); button->hide(); }
    importMenu->addAction("Import files", importButton, &QPushButton::click);
    importMenu->addAction("Import folder", folderButton, &QPushButton::click);
    importMenuButton->setMenu(importMenu);
    header->addWidget(importMenuButton);
    auto manageButton = new QPushButton("Manage");
    auto manageMenu = new QMenu(manageButton);
    manageMenu->addAction("Remove selected song", removeButton, &QPushButton::click);
    manageButton->setMenu(manageMenu);
    header->addWidget(manageButton);
    libraryLayout->addLayout(header);
    libraryLayout->addWidget(songCount);
    libraryLayout->addWidget(searchBar);
    libraryLayout->addWidget(songTable);

    contentLayout->addWidget(sidebar);
    contentLayout->addWidget(libraryPanel, 1);

    mainLayout->addLayout(contentLayout, 1);

    // Playback panel
    QWidget *playerPanel = new QWidget();
    playerPanel->setObjectName("player");

    QVBoxLayout *playerLayout = new QVBoxLayout(playerPanel);
    QHBoxLayout *controls = new QHBoxLayout();

    QLabel *nowPlaying = new QLabel("No song playing");
    QLabel *nowArtist = new QLabel();
    nowPlaying->setStyleSheet("font-weight: 600; font-size: 14px; background: transparent;");
    nowArtist->setStyleSheet("color: #b3b3b3; font-size: 12px; background: transparent;");
    nowPlaying->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Preferred);
    nowArtist->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Preferred);
    QVBoxLayout *trackInfo = new QVBoxLayout();
    trackInfo->setSpacing(3);
    trackInfo->addWidget(nowPlaying);
    trackInfo->addWidget(nowArtist);
    QPushButton *heart = new QPushButton(QStringLiteral("♡"));
    heart->setCheckable(true);
    heart->setEnabled(false);
    heart->setToolTip("Like current song");
    auto showTrack = [=](const Song &song) {
        nowPlaying->setText(song.title);
        nowPlaying->setToolTip(song.title);
        nowArtist->setText(song.artist);
        heart->setEnabled(true);
        heart->setChecked(song.liked);
        heart->setIcon(transportIcon("heart", QColor(song.liked ? "#1DB954" : "#b3b3b3")));
    };

    QPushButton *previous = new QPushButton(QStringLiteral("⏮"));
    QPushButton *play = new QPushButton(QStringLiteral("▶"));
    QPushButton *next = new QPushButton(QStringLiteral("⏭"));
    QPushButton *shuffle = new QPushButton(QStringLiteral("⤨"));
    QPushButton *repeat = new QPushButton(QStringLiteral("↻"));
    shuffle->setCheckable(true);
    repeat->setCheckable(true);
    QLabel *art = new QLabel(QStringLiteral("♪"));
    art->setFixedSize(64,64);
    art->setAlignment(Qt::AlignCenter);
    art->setStyleSheet("background: #282828; color: #b3b3b3; font-size: 30px; border-radius: 6px;");
    for (QPushButton *b : {previous, next, shuffle, repeat, heart}) {
        b->setFixedSize(34, 36);
        b->setObjectName("transport");
    }
    previous->setToolTip("Previous"); next->setToolTip("Next");
    shuffle->setToolTip("Shuffle"); repeat->setToolTip("Repeat current song");
    play->setToolTip("Play / pause"); play->setFixedSize(42,42);

    play->setObjectName("playButton");

    QSlider *volume = new QSlider(Qt::Horizontal);
    volume->setRange(0, 100);
    volume->setValue(75);
    volume->setFixedWidth(100);

    auto setTransport = [=](QPushButton *button, const QString &name) {
        button->setText(QString()); button->setIconSize(QSize(19,19));
        button->setIcon(transportIcon(name, QColor("#b3b3b3")));
        connect(button, &QPushButton::toggled, this, [=](bool on){
            button->setIcon(transportIcon(name, QColor(on ? "#1DB954" : "#b3b3b3")));
        });
    };
    setTransport(previous,"previous"); setTransport(next,"next");
    setTransport(shuffle,"shuffle"); setTransport(repeat,"repeat"); setTransport(heart,"heart");
    play->setText(QString()); play->setIconSize(QSize(22,22));
    play->setIcon(transportIcon("play", QColor("#121212")));
    QHBoxLayout *left = new QHBoxLayout();
    left->addWidget(art); left->addLayout(trackInfo,1); left->addWidget(heart);
    QVBoxLayout *middle = new QVBoxLayout(); middle->setSpacing(4);
    QHBoxLayout *buttons = new QHBoxLayout(); buttons->setSpacing(10);
    buttons->addStretch(); buttons->addWidget(shuffle); buttons->addWidget(previous);
    buttons->addWidget(play); buttons->addWidget(next); buttons->addWidget(repeat); buttons->addStretch();
    QSlider *progress = new QSlider(Qt::Horizontal); progress->setRange(0,0);
    QLabel *currentTime = new QLabel("0:00"); QLabel *totalTime = new QLabel("0:00");
    for(auto *label : {currentTime,totalTime}) {label->setFixedWidth(42); label->setAlignment(Qt::AlignCenter); label->setStyleSheet("color:#b3b3b3;font-size:11px;background:transparent;");}
    QHBoxLayout *progressLayout = new QHBoxLayout();
    progressLayout->addWidget(currentTime); progressLayout->addWidget(progress,1); progressLayout->addWidget(totalTime);
    middle->addLayout(buttons); middle->addLayout(progressLayout);
    QHBoxLayout *right = new QHBoxLayout(); right->addStretch();
    QLabel *volumeIcon = new QLabel(); volumeIcon->setPixmap(transportIcon("volume",QColor("#b3b3b3")).pixmap(20,20));
    right->addWidget(volumeIcon); right->addWidget(volume);
    controls->setSpacing(12); controls->addLayout(left,1); controls->addLayout(middle,2); controls->addLayout(right,1);
    playerLayout->setContentsMargins(12,8,12,8); playerLayout->addLayout(controls);

    mainLayout->addWidget(playerPanel);

    // Spotify-inspired dark theme
    setStyleSheet(R"(
        QWidget {
            background-color: #121212;
            color: #FFFFFF;
            font-family: "Segoe UI";
            font-size: 14px;
        }

        QWidget#sidebar, QWidget#player {
            background-color: #181818;
            border-radius: 10px;
        }

        QPushButton {
            background-color: #282828;
            border: none;
            border-radius: 6px;
            padding: 12px;
        }

        QPushButton:checked { color: #1DB954; }
        QPushButton:hover {
            background-color: #404040;
        }

        QPushButton#playButton {
            background-color: #ffffff;
            color: black;
            font-size: 19px;
            border-radius: 21px;
            padding: 0;
        }

        QPushButton#playButton:hover { background-color: #dddddd; }
        QPushButton#transport { background: transparent; color: #b3b3b3; font-size: 22px; padding: 0; }
        QPushButton#transport:hover { color: white; background: #282828; }
        QPushButton#transport:checked { color: #1DB954; }
        QPushButton#transport:disabled { color: #555555; }

        QLineEdit {
            background-color: #282828;
            border: 1px solid #333333;
            border-radius: 18px;
            padding: 12px;
        }

        QTableWidget {
            background-color: #181818;
            border: none;
            selection-background-color: #333333;
        }

        QTableWidget::item {
            padding: 8px;
        }

        QHeaderView::section {
            background-color: #181818;
            color: #B3B3B3;
            border: none;
            padding: 10px;
        }

        QWidget#libraryPanel { background: #181818; border-radius: 10px; }
        QWidget#libraryPanel QLabel, QWidget#sidebar QLabel { background: transparent; }
        QPushButton#navButton { text-align: left; padding: 8px 12px; background: transparent; color: #b3b3b3; }
        QPushButton#navButton:hover { background: #282828; color: white; }
        QListWidget#navigation { background: transparent; border: none; outline: none; }
        QListWidget#navigation::item { padding: 10px 8px; border-radius: 6px; color: #b3b3b3; }
        QListWidget#navigation::item:selected { background: #303030; color: white; }
        QListWidget#navigation::item:hover { background: #282828; color: white; }
        QScrollBar:vertical { background: transparent; width: 9px; margin: 0; }
        QScrollBar:horizontal { background: transparent; height: 9px; margin: 0; }
        QScrollBar::handle { background: #555555; border-radius: 4px; min-height: 24px; min-width: 24px; }
        QScrollBar::handle:hover { background: #777777; }
        QScrollBar::add-line, QScrollBar::sub-line { width: 0; height: 0; }
        QScrollBar::add-page, QScrollBar::sub-page { background: transparent; }
        QMenu { background: #282828; border: 1px solid #444444; padding: 4px; }
        QMenu::item { padding: 8px 20px; }
        QMenu::item:selected { background: #404040; }
        QTableWidget::item:hover { background: #252525; }
        QSlider::groove:horizontal {
            background: #535353;
            height: 5px;
            border-radius: 2px;
        }

        QSlider::handle:horizontal {
            background: #1DB954;
            width: 14px;
            margin: -5px 0;
            border-radius: 7px;
        }

        QSlider::sub-page:horizontal {
            background: #1DB954;
        }
    )");

    // Search songs by title or artist
    auto playlists = std::make_shared<QMap<QString, QStringList>>();
    auto history = std::make_shared<QStringList>();
    auto queue = std::make_shared<QStringList>();
    auto settings = std::make_shared<QSettings>(QFileInfo(libraryFilePath()).absolutePath()+"/session.ini", QSettings::IniFormat);
    *queue = settings->value("queue").toStringList();
    auto saveQueue = [=](){ settings->setValue("queue", *queue); settings->sync(); };
    auto queueButton = new QPushButton("Playback Queue", sidebar);
    sidebarLayout->insertWidget(sidebarLayout->count()-1, queueButton);
    auto refreshQueue = [=](){ queueButton->setText(QString("Playback Queue (%1)").arg(queue->size())); };
    refreshQueue();
    connect(queueButton, &QPushButton::clicked, this, [=]() {
        QDialog dialog(this);
        dialog.setWindowTitle("Playback Queue");
        dialog.resize(480, 400);
        QVBoxLayout layout(&dialog);
        QListWidget list;
        list.setSelectionMode(QAbstractItemView::SingleSelection);
        layout.addWidget(&list);
        QPushButton up("Move up"), down("Move down"), remove("Remove"),
            clear("Clear queue"), close("Close");
        for (auto *button : {&up, &down, &remove, &clear, &close}) {
            button->setAutoDefault(false);
            layout.addWidget(button);
        }
        QStringList displayed;
        auto updateButtons = [&]() {
            const int row = list.currentRow();
            const bool valid = row >= 0 && row < list.count();
            up.setEnabled(valid && row > 0);
            down.setEnabled(valid && row + 1 < list.count());
            remove.setEnabled(valid);
            clear.setEnabled(list.count() > 0);
        };
        auto fill = [&](int selected) {
            displayed = *queue;
            list.clear();
            for (const auto &path : displayed) {
                QString title = QFileInfo(path).completeBaseName();
                for (const auto &song : library->songs) {
                    if (song.filePath == path) {
                        title = song.title + " - " + song.artist;
                        break;
                    }
                }
                list.addItem(title);
            }
            if (list.count() > 0)
                list.setCurrentRow(std::clamp(selected, 0, list.count() - 1));
            updateButtons();
        };
        auto sync = [&]() {
            if (displayed != *queue) fill(list.currentRow());
        };
        auto commit = [&](int selected) {
            saveQueue();
            refreshQueue();
            fill(selected);
        };
        auto move = [&](int delta) {
            if (displayed != *queue) { sync(); return; }
            const int i = list.currentRow(), j = i + delta;
            if (i < 0 || i >= queue->size() || j < 0 || j >= queue->size()) return;
            queue->swapItemsAt(i, j);
            commit(j);
        };
        connect(&list, &QListWidget::currentRowChanged, &dialog,
                [&](int) { updateButtons(); });
        connect(&up, &QPushButton::clicked, &dialog, [&]() { move(-1); });
        connect(&down, &QPushButton::clicked, &dialog, [&]() { move(1); });
        connect(&remove, &QPushButton::clicked, &dialog, [&]() {
            if (displayed != *queue) { sync(); return; }
            const int i = list.currentRow();
            if (i < 0 || i >= queue->size()) return;
            queue->removeAt(i);
            commit(i);
        });
        connect(&clear, &QPushButton::clicked, &dialog, [&]() {
            queue->clear();
            commit(0);
        });
        connect(&close, &QPushButton::clicked, &dialog, &QDialog::accept);
        QTimer timer;
        connect(&timer, &QTimer::timeout, &dialog, sync);
        fill(0);
        timer.start(200);
        dialog.exec();
        timer.stop();
    });
    auto view = std::make_shared<QString>("Library");
    const QString playlistPath = QFileInfo(libraryFilePath()).absolutePath() + "/playlists.json";
    QFile playlistFile(playlistPath);
    bool playlistsLoaded = true;
    if (playlistFile.exists()) {
        if (!playlistFile.open(QIODevice::ReadOnly)) playlistsLoaded = false;
        else {
            QJsonParseError err;
            auto doc = QJsonDocument::fromJson(playlistFile.readAll(), &err);
            playlistsLoaded = err.error == QJsonParseError::NoError && doc.isObject();
            auto obj = doc.object(); auto lists = obj.value("playlists").toObject();
            for (auto it=lists.begin(); it!=lists.end(); ++it) {
                QStringList paths; for (const auto &v:it.value().toArray()) paths.append(v.toString());
                playlists->insert(it.key(), paths);
            }
            for (const auto &v:obj.value("history").toArray()) history->append(v.toString());
        }
    }
    auto saveLists = [=]() {
        if (!playlistsLoaded) return;
        QJsonObject lists, obj;
        for(auto it=playlists->cbegin();it!=playlists->cend();++it) lists[it.key()]=QJsonArray::fromStringList(it.value());
        obj["playlists"]=lists; obj["history"]=QJsonArray::fromStringList(*history);
        QSaveFile file(playlistPath); auto data=QJsonDocument(obj).toJson();
        if(!file.open(QIODevice::WriteOnly) || file.write(data)!=data.size() || !file.commit()) QMessageBox::warning(this,"Save Error","Could not save playlists.");
    };
    auto eligible = [=](int i) {
        if(i<0 || i>=int(library->songs.size())) return false;
        const auto &song=library->songs[i];
        if(*view=="Library") return true;
        if(*view=="Liked Songs") return song.liked;
        if(*view=="Recently Played") return history->contains(song.filePath);
        return playlists->value(view->mid(2)).contains(song.filePath);
    };
    auto searchSongs = [=]() {

        QString text = searchBar->text();
        int visibleCount = 0;

        for (int i = 0; i < songTable->rowCount(); i++) {

            bool matches =
                songTable->item(i, 1)->text().contains(
                    text, Qt::CaseInsensitive
                    ) ||
                songTable->item(i, 2)->text().contains(
                    text, Qt::CaseInsensitive
                    );

            const bool visible = matches && eligible(i);
            songTable->setRowHidden(i, !visible);
            if (visible) ++visibleCount;
        }
        songCount->setText(QString("%1 songs").arg(visibleCount));
    };

    connect(searchBar, &QLineEdit::textChanged,
            this, [searchSongs](const QString &) {
                searchSongs();
            });

    auto pages = new QListWidget(sidebar);
    auto createList = new QPushButton("+ New Playlist", sidebar);
    sidebarLayout->insertWidget(sidebarLayout->count()-1, createList);
    sidebarLayout->insertWidget(sidebarLayout->count()-1, pages, 1);
    delete sidebarLayout->takeAt(sidebarLayout->count()-1); // remove trailing stretch
    pages->setObjectName("navigation");
    pages->setSpacing(2);
    pages->setUniformItemSizes(true);
    for(auto *button : {settingsButton, queueButton, createList}) button->setObjectName("navButton");
    auto rebuildPages = [=]() {
        pages->clear();
        for (const QString &name : QStringList{"Library","Liked Songs","Recently Played"}) {
            auto item = new QListWidgetItem(name, pages);
            item->setData(Qt::UserRole, name);
            item->setIcon(style()->standardIcon(name=="Library" ? QStyle::SP_DirHomeIcon : name=="Liked Songs" ? QStyle::SP_DialogYesButton : QStyle::SP_BrowserReload));
        }
        for(auto it=playlists->cbegin();it!=playlists->cend();++it) {
            auto item=new QListWidgetItem(it.key()+QString(" (%1)").arg(it.value().size()),pages);
            item->setData(Qt::UserRole,QString("P:")+it.key());
            item->setIcon(style()->standardIcon(QStyle::SP_DirIcon));
        }
        for (int i=0; i<pages->count(); ++i) {
            if (pages->item(i)->data(Qt::UserRole).toString()==*view) { pages->setCurrentRow(i); break; }
        }
    };
    auto selectPage = [=](QString name) {
        *view=name; heading->setText(name.startsWith("P:")?name.mid(2):name);
        searchBar->clear(); searchSongs(); songTable->clearSelection(); songTable->setCurrentCell(-1,-1);
        for (int i=0; i<pages->count(); ++i) {
            if (pages->item(i)->data(Qt::UserRole).toString()==name) { pages->setCurrentRow(i); break; }
        }
    };
    rebuildPages();
    connect(pages,&QListWidget::itemClicked,this,[=](QListWidgetItem *item){selectPage(item->data(Qt::UserRole).isValid()?item->data(Qt::UserRole).toString():item->text());});
    connect(libraryButton,&QPushButton::clicked,this,[=](){selectPage("Library");});
    connect(createList,&QPushButton::clicked,this,[=](){
        bool ok=false; auto name=QInputDialog::getText(this,"New Playlist","Name:",QLineEdit::Normal,QString(),&ok).trimmed();
        if(!ok || name.isEmpty() || playlists->contains(name)) return;
        playlists->insert(name,QStringList()); saveLists(); rebuildPages(); selectPage("P:"+name);
    });
    pages->setContextMenuPolicy(Qt::CustomContextMenu);
    connect(pages,&QWidget::customContextMenuRequested,this,[=](const QPoint &pos){
        auto item=pages->itemAt(pos); if(!item || !item->data(Qt::UserRole).toString().startsWith("P:")) return;
        auto name=item->data(Qt::UserRole).toString().mid(2); QMenu menu(this);
        auto rename=menu.addAction("Rename playlist"); auto del=menu.addAction("Delete playlist"); auto chosen=menu.exec(pages->viewport()->mapToGlobal(pos));
        if(chosen==rename){bool ok=false; auto n=QInputDialog::getText(this,"Rename","Name:",QLineEdit::Normal,name,&ok).trimmed(); if(!ok || n.isEmpty() || playlists->contains(n)) return; auto paths=playlists->take(name); playlists->insert(n,paths); selectPage("P:"+n);}
        else if(chosen==del){if(QMessageBox::question(this,"Delete playlist","Delete this playlist?")!=QMessageBox::Yes)return; playlists->remove(name); selectPage("Library");} else return;
        saveLists(); rebuildPages();
    });

    // Display previously saved songs
    for (const Song &song : library->songs) {

        int row = songTable->rowCount();

        songTable->insertRow(row);

        songTable->setItem(row, 0,
                           new QTableWidgetItem(QString::number(row + 1)));

        songTable->setItem(row, 1,
                           new QTableWidgetItem(song.title));

        songTable->setItem(row, 2,
                           new QTableWidgetItem(song.artist));

        songTable->setItem(row, 3,
                           new QTableWidgetItem(
                               song.seconds > 0
                                   ? formatTime(song.seconds)
                                   : QString("--:--")
                               ));

        songTable->setItem(row, 4,
                           new QTableWidgetItem(QString::number(song.plays)));
    }

    songCount->setText(
        QString("%1 songs").arg(
            static_cast<int>(library->songs.size())
            )
        );

    // Automatic saving
    auto autoSave = [=]() {

        if (!libraryLoaded)
            return;

        if (!saveLibrary(*library)) {
            QMessageBox::warning(
                this,
                "Save Error",
                "Could not save the music library to:\n" + libraryFilePath()
                );
        }
    };

    connect(storageButton, &QPushButton::clicked, this, [=]() {
        QMessageBox::information(this, "Library Storage",
                                 libraryFilePath() + "\n\nFile exists: " +
                                     (QFile::exists(libraryFilePath()) ? QString("Yes") : QString("No")));
        QDesktopServices::openUrl(QUrl::fromLocalFile(QFileInfo(libraryFilePath()).absolutePath()));
    });

    songTable->setIconSize(QSize(40,40));
    songTable->verticalHeader()->setDefaultSectionSize(52);
    auto updateCover = [=](int i) {
        if(i<0 || i>=int(library->songs.size())) return;
        QImage img=songCover(library->songs[i]);
        if(songTable->item(i,1)) songTable->item(i,1)->setIcon(img.isNull()?QIcon():QIcon(QPixmap::fromImage(img)));
        if(i==library->currentIndex) {
            if(img.isNull()) { art->setPixmap(QPixmap()); art->setText(QStringLiteral("♪")); }
            else art->setPixmap(QPixmap::fromImage(img).scaled(64,64,Qt::KeepAspectRatio,Qt::SmoothTransformation));
        }
    };
    auto network=new QNetworkAccessManager(this);
    auto requests=std::make_shared<QSet<QString>>();
    auto fetchCover=[=](int i) {
        if(i<0 || i>=int(library->songs.size())) return;
        auto &song=library->songs[i];
        if(!songCover(song).isNull()) { updateCover(i); return; }
        QDir folder=QFileInfo(song.filePath).absoluteDir();
        for(const QString &name: QStringList{ "cover.jpg","folder.jpg","cover.png","folder.png","front.jpg" }) {
            QImage img(folder.filePath(name));
            if(!img.isNull()) { song.cachedCover=encodeCover(img); updateCover(i); autoSave(); return; }
        }
        QString path=song.filePath, title=song.title, artist=song.artist;
        if(artist.isEmpty() || artist=="Unknown Artist" || requests->contains(path)) return;
        requests->insert(path);
        QUrl url("https://itunes.apple.com/search"); QUrlQuery query;
        query.addQueryItem("term",title+" "+artist); query.addQueryItem("entity","song"); query.addQueryItem("limit","15"); url.setQuery(query);
        QNetworkRequest req(url); req.setTransferTimeout(15000);
        auto reply=network->get(req);
        connect(reply,&QNetworkReply::finished,this,[=]() {
            QByteArray data=reply->readAll(); bool ok=reply->error()==QNetworkReply::NoError; reply->deleteLater();
            QString imageUrl;
            if(ok) for(const auto &v:QJsonDocument::fromJson(data).object().value("results").toArray()) {
                    auto o=v.toObject();
                    if(o.value("trackName").toString().compare(title,Qt::CaseInsensitive)==0 && o.value("artistName").toString().compare(artist,Qt::CaseInsensitive)==0) { imageUrl=o.value("artworkUrl100").toString(); break; }
                }
            if(imageUrl.isEmpty()) { requests->remove(path); return; }
            imageUrl.replace("100x100bb","600x600bb");
            QNetworkRequest imageRequest{QUrl(imageUrl)}; imageRequest.setTransferTimeout(15000);
            auto imageReply=network->get(imageRequest);
            connect(imageReply,&QNetworkReply::finished,this,[=]() {
                QImage img; if(imageReply->error()==QNetworkReply::NoError) img=QImage::fromData(imageReply->readAll());
                imageReply->deleteLater(); requests->remove(path);
                if(img.isNull()) return;
                for(int j=0;j<int(library->songs.size());++j) {
                    auto &track=library->songs[j];
                    if(track.filePath==path && track.title==title && track.artist==artist && songCover(track).isNull()) {
                        track.cachedCover=encodeCover(img); updateCover(j); autoSave(); break;
                    }
                }
            });
        });
    };
    for(int i=0;i<int(library->songs.size());++i) updateCover(i);
    // Metadata scanner: separate muted player, one file at a time.
    auto scanner = new QMediaPlayer(this);
    auto pending = std::make_shared<QStringList>();
    auto scanPath = std::make_shared<QString>();
    auto timer = new QTimer(this);
    timer->setSingleShot(true);
    auto startScan = [=]() {
        if (!scanPath->isEmpty() || pending->isEmpty()) return;
        *scanPath = pending->takeFirst();
        timer->start(8000);
        scanner->setSource(QUrl::fromLocalFile(*scanPath));
    };
    auto finishScan = [=]() {
        if (scanPath->isEmpty()) return;
        timer->stop();
        scanPath->clear();
        scanner->setSource(QUrl());
        QTimer::singleShot(0, this, startScan);
    };
    auto readScan = [=]() {
        if (scanPath->isEmpty()) return;
        auto md = scanner->metaData();
        for (int i=0; i < static_cast<int>(library->songs.size()); ++i) {
            auto &song = library->songs[i];
            if (song.filePath != *scanPath) continue;
            auto title = md.stringValue(QMediaMetaData::Title);
            auto artist = md.stringValue(QMediaMetaData::ContributingArtist);
            if (!song.manualInfo && !title.isEmpty()) song.title = title;
            if (!song.manualInfo && !artist.isEmpty()) song.artist = artist;
            if(song.cachedCover.isEmpty()) song.cachedCover=encodeCover(embeddedCover(md));
            updateCover(i);
            if (scanner->duration()>0) song.seconds = int(scanner->duration()/1000);
            songTable->item(i,1)->setText(song.title);
            songTable->item(i,2)->setText(song.artist);
            if (song.seconds>0) songTable->item(i,3)->setText(formatTime(song.seconds));
            searchSongs();
            autoSave();
            break;
        }
    };
    connect(scanner, &QMediaPlayer::metaDataChanged, this, readScan);
    connect(scanner, &QMediaPlayer::durationChanged, this, [=](qint64){ readScan(); });
    connect(scanner, &QMediaPlayer::mediaStatusChanged, this, [=](QMediaPlayer::MediaStatus status){
        if (status == QMediaPlayer::LoadedMedia || status == QMediaPlayer::InvalidMedia) {
            readScan();
            for(int i=0;i<int(library->songs.size());++i) if(library->songs[i].filePath==*scanPath) fetchCover(i);
            QTimer::singleShot(0, this, finishScan);
        }
    });
    connect(timer, &QTimer::timeout, this, [=](){ readScan(); finishScan(); });
    for(const auto &song:library->songs) if(songCover(song).isNull()) pending->append(song.filePath);
    QTimer::singleShot(0,this,startScan);
    auto importFiles = [=](const QStringList &files) {
        for (const QString &file : files) {

            bool duplicate = false;

            for (const Song &song : library->songs) {
                if (song.filePath == file) {
                    duplicate = true;
                    break;
                }
            }

            if (duplicate)
                continue;

            Song song;

            song.title = QFileInfo(file).completeBaseName();
            song.artist = "Unknown Artist";
            song.filePath = file;

            library->songs.push_back(song);
            pending->append(file);

            int row = songTable->rowCount();

            songTable->insertRow(row);

            songTable->setItem(row, 0,
                               new QTableWidgetItem(QString::number(row + 1)));

            songTable->setItem(row, 1,
                               new QTableWidgetItem(song.title));

            songTable->setItem(row, 2,
                               new QTableWidgetItem(song.artist));

            songTable->setItem(row, 3,
                               new QTableWidgetItem("--:--"));

            songTable->setItem(row, 4,
                               new QTableWidgetItem("0"));
        }

        songCount->setText(
            QString("%1 songs").arg(
                static_cast<int>(library->songs.size())
                )
            );

        searchSongs();
        autoSave();
        startScan();
    };
    connect(importButton, &QPushButton::clicked, this, [=](){
        importFiles(QFileDialog::getOpenFileNames(this, "Import Music", QString(), "Audio Files (*.mp3 *.wav *.flac *.m4a *.ogg *.aac)"));
    });
    connect(folderButton, &QPushButton::clicked, this, [=](){
        auto folder = QFileDialog::getExistingDirectory(this, "Import Folder");
        if (folder.isEmpty()) return;
        QStringList files;
        QDirIterator it(folder, {"*.mp3","*.wav","*.flac","*.m4a","*.ogg","*.aac"}, QDir::Files, QDirIterator::Subdirectories);
        while(it.hasNext()) files.append(it.next());
        importFiles(files);
    });
    auto refresh = [=](){
        songTable->setRowCount(0);
        for (const auto &song : library->songs) {
            int i = songTable->rowCount(); songTable->insertRow(i);
            QStringList values{QString::number(i+1),song.title,song.artist,song.seconds>0?formatTime(song.seconds):QString("--:--"),QString::number(song.plays)};
            for(int j=0;j<5;++j) songTable->setItem(i,j,new QTableWidgetItem(values[j]));
            updateCover(i);
        }
        songCount->setText(QString("%1 songs").arg(int(library->songs.size())));
        searchSongs();
        if(library->currentIndex>=0) songTable->selectRow(library->currentIndex);
    };
    connect(removeButton,&QPushButton::clicked,this,[=](){
        int i=songTable->currentRow(); if(i<0) return;
        if(QMessageBox::question(this,"Remove Song","Remove from library? The audio file will not be deleted.")!=QMessageBox::Yes) return;
        if(i==library->currentIndex){ player->stop(); library->currentIndex=-1; player->setSource(QUrl()); nowPlaying->setText("No song playing"); nowArtist->clear(); heart->setChecked(false); heart->setEnabled(false); heart->setIcon(transportIcon("heart", QColor("#b3b3b3"))); art->setPixmap(QPixmap()); art->setText(QStringLiteral("♪")); }
        else if(i<library->currentIndex) --library->currentIndex;
        for(auto it=playlists->begin();it!=playlists->end();++it) it.value().removeAll(library->songs[i].filePath); history->removeAll(library->songs[i].filePath); queue->removeAll(library->songs[i].filePath); saveQueue(); refreshQueue(); saveLists(); rebuildPages();
        library->songs.erase(library->songs.begin()+i); refresh(); autoSave();
    });
    songTable->setContextMenuPolicy(Qt::CustomContextMenu);
    connect(songTable, &QWidget::customContextMenuRequested, this, [=](const QPoint &pos){
        int i = songTable->rowAt(pos.y());
        if (i < 0 || i >= int(library->songs.size())) return;
        QString path = library->songs[i].filePath;
        QMenu menu(this);
        QAction *edit = menu.addAction("Edit Song Info");
        auto enqueue=menu.addAction("Add to queue"); auto playNext=menu.addAction("Play next");
        QAction *retry=menu.addAction("Find album cover online");
        auto addMenu=menu.addMenu("Add to playlist");
        QMap<QAction*,QString> actions;
        for(auto it=playlists->cbegin();it!=playlists->cend();++it) actions.insert(addMenu->addAction(it.key()),it.key());
        addMenu->setEnabled(!actions.isEmpty());
        auto like=menu.addAction(library->songs[i].liked?"Unlike song":"Like song");
        QAction *removeFrom=nullptr;
        if(view->startsWith("P:")) removeFrom=menu.addAction("Remove from this playlist");
        auto chosen=menu.exec(songTable->viewport()->mapToGlobal(pos));
        if(chosen==enqueue || chosen==playNext){if(chosen==playNext)queue->prepend(path);else queue->append(path);saveQueue();refreshQueue();return;}
        if(actions.contains(chosen)){
            const QString name=actions.value(chosen);
            auto &paths=(*playlists)[name];
            if(!paths.contains(path)) paths.append(path);
            saveLists(); rebuildPages(); selectPage("P:"+name);
            return;
        }
        if(chosen && chosen==removeFrom){(*playlists)[view->mid(2)].removeAll(path); saveLists(); rebuildPages(); searchSongs(); return;}
        if(chosen==like){library->songs[i].liked=!library->songs[i].liked; if(i==library->currentIndex) showTrack(library->songs[i]); autoSave(); searchSongs(); return;}
        if(chosen==retry) { fetchCover(i); return; }
        if(chosen!=edit) return;
        Song original = library->songs[i];
        QDialog dialog(this);
        dialog.setWindowTitle("Edit Song Info");
        QFormLayout form(&dialog);
        QLineEdit title(original.title), artist(original.artist), album(original.album);
        form.addRow("Title", &title);
        form.addRow("Artist", &artist);
        form.addRow("Album", &album);
        QString cover = original.customCover;
        QPushButton choose("Choose artwork"), clear("Use embedded artwork");
        form.addRow(&choose); form.addRow(&clear);
        connect(&choose, &QPushButton::clicked, &dialog, [&](){
            QString file = QFileDialog::getOpenFileName(&dialog,"Choose artwork",QString(),"Images (*.png *.jpg *.jpeg *.webp)");
            if(file.isEmpty()) return;
            QImage img(file);
            if(img.isNull()) { QMessageBox::warning(&dialog,"Artwork","Unable to read image."); return; }
            QByteArray bytes; QBuffer buffer(&bytes); buffer.open(QIODevice::WriteOnly);
            if(img.scaled(512,512,Qt::KeepAspectRatio,Qt::SmoothTransformation).save(&buffer,"PNG")) {
                cover = QString::fromLatin1(bytes.toBase64()); choose.setText("Artwork selected");
            }
        });
        connect(&clear,&QPushButton::clicked,&dialog,[&](){cover.clear(); choose.setText("Choose artwork");});
        QDialogButtonBox buttons(QDialogButtonBox::Save | QDialogButtonBox::Cancel);
        form.addRow(&buttons);
        connect(&buttons,&QDialogButtonBox::accepted,&dialog,&QDialog::accept);
        connect(&buttons,&QDialogButtonBox::rejected,&dialog,&QDialog::reject);
        if(dialog.exec()!=QDialog::Accepted) return;
        for(int j=0;j<int(library->songs.size());++j){
            Song &song=library->songs[j]; if(song.filePath!=path) continue;
            song.title=title.text().trimmed().isEmpty()?original.title:title.text().trimmed();
            song.artist=artist.text().trimmed().isEmpty()?QString("Unknown Artist"):artist.text().trimmed();
            song.album=album.text().trimmed(); song.customCover=cover; song.manualInfo=true;
            songTable->item(j,1)->setText(song.title); songTable->item(j,2)->setText(song.artist);
            if(j==library->currentIndex){
                showTrack(song);
                QImage img=QImage::fromData(QByteArray::fromBase64(cover.toLatin1()));
                if(img.isNull()) img=player->metaData().value(QMediaMetaData::CoverArtImage).value<QImage>();
                if(img.isNull()) {art->setPixmap(QPixmap()); art->setText(QStringLiteral("♪"));}
                else art->setPixmap(QPixmap::fromImage(img).scaled(64,64,Qt::KeepAspectRatio,Qt::SmoothTransformation));
            }
            updateCover(j); fetchCover(j); searchSongs(); autoSave(); break;
        }
    });
    auto sortColumn=std::make_shared<int>(-1);
    auto ascending=std::make_shared<bool>(true);
    songTable->horizontalHeader()->setSectionsClickable(true);
    connect(songTable->horizontalHeader(),&QHeaderView::sectionClicked,this,[=](int col){
        if(col==0) return;
        *ascending=(*sortColumn==col)? !*ascending:true; *sortColumn=col;
        QString current=library->currentIndex>=0?library->songs[library->currentIndex].filePath:QString();
        std::stable_sort(library->songs.begin(),library->songs.end(),[=](const Song&a,const Song&b){
            int cmp=0;
            if(col==1) cmp=QString::compare(a.title,b.title,Qt::CaseInsensitive);
            if(col==2) cmp=QString::compare(a.artist,b.artist,Qt::CaseInsensitive);
            if(col==3) cmp=(a.seconds>b.seconds)-(a.seconds<b.seconds);
            if(col==4) cmp=(a.plays>b.plays)-(a.plays<b.plays);
            return *ascending?cmp<0:cmp>0;
        });
        library->currentIndex=-1;
        for(int i=0;i<int(library->songs.size());++i) if(library->songs[i].filePath==current) library->currentIndex=i;
        songTable->horizontalHeader()->setSortIndicatorShown(true);
        songTable->horizontalHeader()->setSortIndicator(col,*ascending?Qt::AscendingOrder:Qt::DescendingOrder);
        refresh(); autoSave();
    });

    connect(heart, &QPushButton::clicked, this, [=](bool liked) {
        int i = library->currentIndex;
        if (i < 0 || i >= int(library->songs.size())) return;
        library->songs[i].liked = liked;
        showTrack(library->songs[i]);
        autoSave(); searchSongs();
    });

    // Return to full library
    connect(libraryButton, &QPushButton::clicked,
            searchBar, &QLineEdit::clear);

    // Play a selected song
    auto startTrack = [=](int index, bool autoplay) {

        if (index < 0 ||
            index >= static_cast<int>(library->songs.size()))
            return;

        player->stop();

        library->currentIndex = index;
        library->counted = false;

        Song &song = library->songs[index];

        showTrack(song);
        art->setPixmap(QPixmap());
        art->setText(QStringLiteral("♪"));
        QImage custom = songCover(song);
        fetchCover(index);
        if (!custom.isNull()) art->setPixmap(QPixmap::fromImage(custom).scaled(64,64,Qt::KeepAspectRatio,Qt::SmoothTransformation));

        progress->setRange(0, 0);
        currentTime->setText("0:00");
        totalTime->setText("0:00");

        songTable->selectRow(index);

        player->setSource(
            QUrl::fromLocalFile(song.filePath)
            );

        player->setPosition(0);
        if(autoplay) player->play();
    };
    auto playSong=[=](int index){startTrack(index,true);};

    // Double-click a song to play it
    connect(songTable, &QTableWidget::cellDoubleClicked,
            this, [playSong](int row, int) {
                playSong(row);
            });

    // Play and pause
    connect(play, &QPushButton::clicked,
            this, [=]() {

                int selected = songTable->currentRow();

                if (selected >= 0 &&
                    selected != library->currentIndex) {

                    playSong(selected);
                }
                else if (player->playbackState() ==
                         QMediaPlayer::PlayingState) {

                    player->pause();
                }
                else if (library->currentIndex >= 0) {

                    player->play();
                }
                else if (!library->songs.empty()) {

                    for(int i=0;i<int(library->songs.size());++i) if(eligible(i)){playSong(i);break;}
                }
            });

    // Update button and play counter
    connect(player, &QMediaPlayer::playbackStateChanged,
            this, [=](QMediaPlayer::PlaybackState state) {

                bool playing =
                    state == QMediaPlayer::PlayingState;

                play->setIcon(transportIcon(playing ? "pause" : "play", QColor("#121212")));

                int index = library->currentIndex;

                if (playing && index >= 0 && !library->counted) {

                    library->songs[index].plays++;
                    history->removeAll(library->songs[index].filePath); history->prepend(library->songs[index].filePath); while(history->size()>100) history->removeLast(); saveLists(); searchSongs();
                    library->counted = true;

                    songTable->item(index, 4)->setText(
                        QString::number(library->songs[index].plays)
                        );
                    autoSave();
                }
            });

    auto candidates=[=](){std::vector<int> result; for(int i=0;i<int(library->songs.size());++i) if(eligible(i)) result.push_back(i); return result;};
    auto advance=[=](int direction,bool wrap){
        if(direction>0){while(!queue->isEmpty()){QString path=queue->takeFirst();saveQueue();refreshQueue();auto it=std::find_if(library->songs.begin(),library->songs.end(),[&](const Song &song){return song.filePath==path;});if(it!=library->songs.end()&&QFileInfo::exists(path)){playSong(int(it-library->songs.begin()));return;}}}
        auto list=candidates(); if(list.empty())return; auto it=std::find(list.begin(),list.end(),library->currentIndex); int n=int(list.size()); int pos=it==list.end()?(direction>0?-1:n):int(it-list.begin()); if(shuffle->isChecked() && direction>0 && n>1){int r=QRandomGenerator::global()->bounded(n-1); if(pos>=0 && pos<n && r>=pos)++r; playSong(list[r]); return;} int target=pos+direction; if(wrap)target=(target+n)%n; if(target>=0 && target<n)playSong(list[target]);};
    connect(next,&QPushButton::clicked,this,[=](){advance(1,true);});
    connect(previous,&QPushButton::clicked,this,[=](){advance(-1,true);});
    connect(player,&QMediaPlayer::mediaStatusChanged,this,[=](QMediaPlayer::MediaStatus status){
        if(status!=QMediaPlayer::EndOfMedia || library->currentIndex<0)return;
        if(repeat->isChecked()){player->setPosition(0); library->counted=false; player->play();} else advance(1,false);
    });

    // Volume control
    connect(volume, &QSlider::valueChanged,
            this, [audio](int value) {

                audio->setVolume(value / 100.0);
            });

    // Update playback duration
    connect(player, &QMediaPlayer::durationChanged,
            this, [=](qint64 duration) {

                progress->setMaximum(
                    static_cast<int>(duration / 1000)
                    );

                totalTime->setText(formatTime(duration / 1000));

                int index = library->currentIndex;

                if (index >= 0 && duration > 0) {

                    library->songs[index].seconds =
                        static_cast<int>(duration / 1000);

                    songTable->item(index, 3)->setText(
                        formatTime(duration / 1000)
                        );
                    autoSave();
                }
            });

    // Update progress slider
    connect(player, &QMediaPlayer::positionChanged,
            this, [=](qint64 position) {

                if (!progress->isSliderDown()) {
                    progress->setValue(
                        static_cast<int>(position / 1000)
                        );
                }

                currentTime->setText(formatTime(position / 1000));
            });

    // Seek through a song
    connect(progress, &QSlider::sliderReleased,
            this, [=]() {

                player->setPosition(
                    static_cast<qint64>(progress->value()) * 1000
                    );
            });

    // Read song metadata
    connect(player, &QMediaPlayer::metaDataChanged,
            this, [=]() {

                int index = library->currentIndex;

                if (index < 0)
                    return;

                QMediaMetaData metadata = player->metaData();
                QImage cover = metadata.value(QMediaMetaData::CoverArtImage).value<QImage>();
                if(cover.isNull()) cover=metadata.value(QMediaMetaData::ThumbnailImage).value<QImage>();
                if(!library->songs[index].customCover.isEmpty()) cover=QImage::fromData(QByteArray::fromBase64(library->songs[index].customCover.toLatin1()));
                if(!cover.isNull()) art->setPixmap(QPixmap::fromImage(cover).scaled(64,64,Qt::KeepAspectRatio,Qt::SmoothTransformation));

                QString title =
                    metadata.stringValue(QMediaMetaData::Title);

                QString artist =
                    metadata.stringValue(
                        QMediaMetaData::ContributingArtist
                        );

                Song &song = library->songs[index];
                QImage embedded=embeddedCover(metadata);
                if(!embedded.isNull()) song.cachedCover=encodeCover(embedded);
                updateCover(index);

                if (!song.manualInfo && !title.isEmpty())
                    song.title = title;

                if (!song.manualInfo && !artist.isEmpty())
                    song.artist = artist;

                songTable->item(index, 1)->setText(song.title);
                songTable->item(index, 2)->setText(song.artist);

                showTrack(song);
                fetchCover(index);

                searchSongs();
                autoSave();
            });

    // Statistics from your original program
    connect(statsButton, &QPushButton::clicked,
            this, [=]() {

                if (library->songs.empty()) {

                    QMessageBox::information(
                        this, "Statistics", "Your library is empty."
                        );

                    return;
                }

                int totalSeconds = 0;
                int totalPlays = 0;
                int knownDurations = 0;
                int mostPlayed = 0;

                for (int i = 0;
                     i < static_cast<int>(library->songs.size());
                     i++) {

                    totalSeconds += library->songs[i].seconds;
                    totalPlays += library->songs[i].plays;

                    if (library->songs[i].seconds > 0)
                        knownDurations++;

                    if (library->songs[i].plays >
                        library->songs[mostPlayed].plays) {

                        mostPlayed = i;
                    }
                }

                QString report;

                report += QString("Total songs: %1\n")
                              .arg(static_cast<int>(library->songs.size()));

                report += QString("Known duration: %1\n")
                              .arg(formatTime(totalSeconds));

                report += QString("Total plays: %1\n")
                              .arg(totalPlays);

                report += QString("Durations loaded: %1/%2\n")
                              .arg(knownDurations)
                              .arg(static_cast<int>(library->songs.size()));

                report += QString("Most played: %1")
                              .arg(totalPlays > 0
                                       ? library->songs[mostPlayed].title
                                       : QString("None"));

                QMessageBox::information(
                    this, "Library Statistics", report
                    );
            });

    // Restore session without automatically playing audio.
    volume->setValue(qBound(0,settings->value("volume",75).toInt(),100));
    audio->setVolume(volume->value()/100.0);
    shuffle->setChecked(settings->value("shuffle",false).toBool());
    repeat->setChecked(settings->value("repeat",false).toBool());
    auto pendingSeek=std::make_shared<qint64>(-1);
    const QString savedTrack=settings->value("track").toString();
    connect(player,&QMediaPlayer::seekableChanged,this,[=](bool seekable){if(seekable&&*pendingSeek>=0&&player->source().toLocalFile()==savedTrack){auto p=*pendingSeek;*pendingSeek=-1;player->setPosition(p);}});
    connect(player,&QMediaPlayer::sourceChanged,this,[=](const QUrl &url){if(url.toLocalFile()!=savedTrack)*pendingSeek=-1;});
    for(int i=0;i<int(library->songs.size());++i){if(!savedTrack.isEmpty()&&library->songs[i].filePath==savedTrack&&QFileInfo::exists(savedTrack)){*pendingSeek=qMax<qint64>(0,settings->value("position",0).toLongLong());startTrack(i,false);if(player->isSeekable()&&*pendingSeek>=0){player->setPosition(*pendingSeek);*pendingSeek=-1;}break;}}
    auto saveSession=[=](){settings->setValue("volume",volume->value());settings->setValue("shuffle",shuffle->isChecked());settings->setValue("repeat",repeat->isChecked());int i=library->currentIndex;settings->setValue("track",i>=0&&i<int(library->songs.size())?library->songs[i].filePath:QString());settings->setValue("position",*pendingSeek>=0?*pendingSeek:player->position());settings->sync();};
    auto sessionTimer=new QTimer(this); connect(sessionTimer,&QTimer::timeout,this,saveSession);sessionTimer->start(3000);
    connect(qApp,&QCoreApplication::aboutToQuit,this,saveSession);
    connect(volume,&QSlider::valueChanged,this,[=](int){saveSession();});
    connect(shuffle,&QPushButton::toggled,this,[=](bool){saveSession();});
    connect(repeat,&QPushButton::toggled,this,[=](bool){saveSession();});

    // Handle audio playback errors
    connect(player, &QMediaPlayer::errorOccurred,
            this, [=](QMediaPlayer::Error error,
                const QString &message) {

                if (error != QMediaPlayer::NoError) {

                    QMessageBox::warning(
                        this, "Playback Error", message
                        );
                }
            });
}

MainWindow::~MainWindow()
{
    delete ui;
}
