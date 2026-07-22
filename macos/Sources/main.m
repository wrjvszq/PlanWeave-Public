#import <Cocoa/Cocoa.h>
#import <PDFKit/PDFKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <WebKit/WebKit.h>
#import <math.h>

static NSString * const RhythmBoardName = @"PlanWeave";
static NSString * const RhythmBoardURLString = @"http://127.0.0.1:43113";
static NSInteger const PlanWeaveLocalPort = 43113;

@interface PlanWeaveLocalServer : NSObject
@property(nonatomic, strong) NSTask *task;
@property(nonatomic, strong) NSURLSessionDataTask *healthCheckTask;
- (BOOL)start:(NSError **)error;
- (void)waitUntilReadyWithCompletion:(void (^)(BOOL ready))completion;
- (void)stop;
@end

@implementation PlanWeaveLocalServer

- (BOOL)start:(NSError **)error {
    if (self.task && self.task.running) return YES;

    NSString *resourcesPath = NSBundle.mainBundle.resourcePath;
    NSString *nodePath = [resourcesPath stringByAppendingPathComponent:@"Runtime/node"];
    NSString *serverPath = [resourcesPath stringByAppendingPathComponent:@"Web/server.mjs"];
    NSString *clientPath = [resourcesPath stringByAppendingPathComponent:@"Web/dist/client"];
    for (NSString *path in @[nodePath, serverPath, clientPath]) {
        if (![NSFileManager.defaultManager fileExistsAtPath:path]) {
            if (error) {
                *error = [NSError errorWithDomain:@"com.cnpmf2010.planweave.local-server"
                                             code:1
                                         userInfo:@{NSLocalizedDescriptionKey: @"安装包缺少本地网页运行文件。"}];
            }
            return NO;
        }
    }

    self.task = [[NSTask alloc] init];
    self.task.executableURL = [NSURL fileURLWithPath:nodePath];
    self.task.arguments = @[serverPath];
    self.task.currentDirectoryURL = [NSURL fileURLWithPath:[resourcesPath stringByAppendingPathComponent:@"Web"]];
    NSMutableDictionary<NSString *, NSString *> *environment = NSProcessInfo.processInfo.environment.mutableCopy;
    environment[@"PORT"] = [NSString stringWithFormat:@"%ld", (long)PlanWeaveLocalPort];
    environment[@"HOST"] = @"127.0.0.1";
    environment[@"ASSETS_DIR"] = clientPath;
    NSArray<NSURL *> *applicationSupportURLs = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask];
    NSURL *dataDirectory = [applicationSupportURLs.firstObject URLByAppendingPathComponent:@"PlanWeave" isDirectory:YES];
    environment[@"PLANWEAVE_DATA_FILE"] = [[dataDirectory URLByAppendingPathComponent:@"board.json"] path];
    self.task.environment = environment;
    self.task.standardOutput = [NSPipe pipe];
    self.task.standardError = [NSPipe pipe];
    return [self.task launchAndReturnError:error];
}

- (void)probeWithAttemptsRemaining:(NSInteger)attempts completion:(void (^)(BOOL ready))completion {
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:RhythmBoardURLString]
                                                            cachePolicy:NSURLRequestReloadIgnoringLocalCacheData
                                                        timeoutInterval:1];
    self.healthCheckTask = [NSURLSession.sharedSession dataTaskWithRequest:request
                                                         completionHandler:^(__unused NSData *data, NSURLResponse *response, __unused NSError *error) {
        BOOL ready = [(NSHTTPURLResponse *)response statusCode] == 200;
        if (ready || attempts <= 1 || !self.task.running) {
            dispatch_async(dispatch_get_main_queue(), ^{ completion(ready); });
            return;
        }
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.1 * NSEC_PER_SEC)), dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
            [self probeWithAttemptsRemaining:attempts - 1 completion:completion];
        });
    }];
    [self.healthCheckTask resume];
}

- (void)waitUntilReadyWithCompletion:(void (^)(BOOL ready))completion {
    [self probeWithAttemptsRemaining:50 completion:completion];
}

- (void)stop {
    [self.healthCheckTask cancel];
    self.healthCheckTask = nil;
    if (self.task.running) [self.task terminate];
    self.task = nil;
}

@end

@interface BoardWindowController : NSWindowController <WKNavigationDelegate, WKUIDelegate>
@property(nonatomic, strong) WKWebView *webView;
@property(nonatomic, strong) NSVisualEffectView *statusView;
@property(nonatomic, strong) NSTextField *statusLabel;
@end

@implementation BoardWindowController

- (instancetype)init {
    NSWindow *window = [[NSWindow alloc]
        initWithContentRect:NSMakeRect(0, 0, 1440, 900)
        styleMask:NSWindowStyleMaskTitled |
                  NSWindowStyleMaskClosable |
                  NSWindowStyleMaskMiniaturizable |
                  NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered
        defer:NO];

    self = [super initWithWindow:window];
    if (self) {
        window.title = RhythmBoardName;
        window.minSize = NSMakeSize(980, 640);
        window.releasedWhenClosed = NO;
        window.tabbingMode = NSWindowTabbingModeDisallowed;
        [window setFrameAutosaveName:@"RhythmBoardMainWindow"];
        [self buildContent];
        [self loadBoard];
    }
    return self;
}

- (void)buildContent {
    NSView *root = [[NSView alloc] initWithFrame:NSZeroRect];
    root.wantsLayer = YES;
    root.layer.backgroundColor = NSColor.windowBackgroundColor.CGColor;
    self.window.contentView = root;

    WKWebViewConfiguration *configuration = [[WKWebViewConfiguration alloc] init];
    configuration.websiteDataStore = WKWebsiteDataStore.defaultDataStore;
    configuration.applicationNameForUserAgent = @"RhythmBoardMac/1.0";
    configuration.defaultWebpagePreferences.allowsContentJavaScript = YES;

    self.webView = [[WKWebView alloc] initWithFrame:NSZeroRect configuration:configuration];
    self.webView.translatesAutoresizingMaskIntoConstraints = NO;
    self.webView.navigationDelegate = self;
    self.webView.UIDelegate = self;
    self.webView.allowsBackForwardNavigationGestures = YES;
    self.webView.allowsMagnification = YES;
    [root addSubview:self.webView];

    self.statusLabel = [NSTextField wrappingLabelWithString:@""];
    self.statusLabel.alignment = NSTextAlignmentCenter;
    self.statusLabel.font = [NSFont systemFontOfSize:14 weight:NSFontWeightMedium];
    self.statusLabel.textColor = NSColor.labelColor;
    self.statusLabel.maximumNumberOfLines = 3;

    NSButton *retryButton = [NSButton buttonWithTitle:@"重新连接" target:self action:@selector(retryLoading:)];
    retryButton.bezelStyle = NSBezelStyleRounded;
    retryButton.keyEquivalent = @"\r";

    NSStackView *stack = [NSStackView stackViewWithViews:@[self.statusLabel, retryButton]];
    stack.translatesAutoresizingMaskIntoConstraints = NO;
    stack.orientation = NSUserInterfaceLayoutOrientationVertical;
    stack.alignment = NSLayoutAttributeCenterX;
    stack.spacing = 14;

    self.statusView = [[NSVisualEffectView alloc] initWithFrame:NSZeroRect];
    self.statusView.translatesAutoresizingMaskIntoConstraints = NO;
    self.statusView.material = NSVisualEffectMaterialPopover;
    self.statusView.blendingMode = NSVisualEffectBlendingModeWithinWindow;
    self.statusView.state = NSVisualEffectStateActive;
    self.statusView.wantsLayer = YES;
    self.statusView.layer.cornerRadius = 14;
    self.statusView.layer.masksToBounds = YES;
    self.statusView.hidden = YES;
    [self.statusView addSubview:stack];
    [root addSubview:self.statusView];

    [NSLayoutConstraint activateConstraints:@[
        [self.webView.leadingAnchor constraintEqualToAnchor:root.leadingAnchor],
        [self.webView.trailingAnchor constraintEqualToAnchor:root.trailingAnchor],
        [self.webView.topAnchor constraintEqualToAnchor:root.topAnchor],
        [self.webView.bottomAnchor constraintEqualToAnchor:root.bottomAnchor],
        [self.statusView.centerXAnchor constraintEqualToAnchor:root.centerXAnchor],
        [self.statusView.centerYAnchor constraintEqualToAnchor:root.centerYAnchor],
        [self.statusView.leadingAnchor constraintGreaterThanOrEqualToAnchor:root.leadingAnchor constant:24],
        [self.statusView.trailingAnchor constraintLessThanOrEqualToAnchor:root.trailingAnchor constant:-24],
        [self.statusView.widthAnchor constraintLessThanOrEqualToConstant:420],
        [stack.leadingAnchor constraintEqualToAnchor:self.statusView.leadingAnchor constant:24],
        [stack.trailingAnchor constraintEqualToAnchor:self.statusView.trailingAnchor constant:-24],
        [stack.topAnchor constraintEqualToAnchor:self.statusView.topAnchor constant:22],
        [stack.bottomAnchor constraintEqualToAnchor:self.statusView.bottomAnchor constant:-22]
    ]];
}

- (void)loadBoard {
    self.statusView.hidden = YES;
    NSURL *url = [NSURL URLWithString:RhythmBoardURLString];
    NSURLRequest *request = [NSURLRequest requestWithURL:url
                                            cachePolicy:NSURLRequestUseProtocolCachePolicy
                                        timeoutInterval:30];
    [self.webView loadRequest:request];
}

- (void)retryLoading:(id)sender {
    [self loadBoard];
}

- (void)reloadPage:(id)sender {
    self.statusView.hidden = YES;
    [self.webView reload];
}

- (void)goBack:(id)sender {
    if (self.webView.canGoBack) [self.webView goBack];
}

- (void)goForward:(id)sender {
    if (self.webView.canGoForward) [self.webView goForward];
}

- (void)openInBrowser:(id)sender {
    [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:RhythmBoardURLString]];
}

- (void)focusBoardSearch:(id)sender {
    NSString *script = @"(() => { const input = document.querySelector('[aria-label=\"搜索事项\"]'); if (!input) return false; input.focus(); input.select(); return true; })()";
    [self.webView evaluateJavaScript:script completionHandler:nil];
}

- (NSError *)exportErrorWithCode:(NSInteger)code description:(NSString *)description {
    return [NSError errorWithDomain:@"com.cnpmf2010.rhythmboard.export"
                               code:code
                           userInfo:@{NSLocalizedDescriptionKey: description}];
}

- (void)showExportError:(NSError *)error {
    NSAlert *alert = [[NSAlert alloc] init];
    alert.messageText = @"无法导出 JPG";
    alert.informativeText = error.localizedDescription ?: @"请稍后重试。";
    alert.alertStyle = NSAlertStyleWarning;
    [alert addButtonWithTitle:@"知道了"];
    [alert beginSheetModalForWindow:self.window completionHandler:nil];
}

- (NSString *)prepareExportScript {
    return @"(() => {"
        "const frame=document.querySelector('.board-frame');"
        "const scroll=document.querySelector('.board-scroll');"
        "const grid=document.querySelector('.board-grid');"
        "if(!frame||!scroll||!grid)return {error:'没有找到可导出的看板'};"
        "if(!window.__rhythmBoardExportState){window.__rhythmBoardExportState={"
            "frameStyle:frame.getAttribute('style'),"
            "scrollStyle:scroll.getAttribute('style'),"
            "bodyStyle:document.body.getAttribute('style'),"
            "htmlStyle:document.documentElement.getAttribute('style'),"
            "scrollLeft:scroll.scrollLeft,windowX:window.scrollX,windowY:window.scrollY};}"
        "let exportStyle=document.getElementById('planweave-export-style');"
        "if(!exportStyle){exportStyle=document.createElement('style');exportStyle.id='planweave-export-style';"
            "exportStyle.textContent='.toast,.filter-options,.period-action-menu,.modal-backdrop{display:none!important}.board-scroll{box-shadow:none!important;scrollbar-width:none!important}';"
            "document.head.appendChild(exportStyle);}"
        "const gridWidth=Math.ceil(grid.scrollWidth);"
        "frame.style.setProperty('max-width','none','important');"
        "frame.style.setProperty('width',(gridWidth+48)+'px','important');"
        "scroll.style.setProperty('overflow','visible','important');"
        "scroll.style.setProperty('width',gridWidth+'px','important');"
        "scroll.style.setProperty('max-width','none','important');"
        "document.body.style.setProperty('min-width',(gridWidth+48)+'px','important');"
        "document.documentElement.style.setProperty('scroll-behavior','auto','important');"
        "scroll.scrollLeft=0;window.scrollTo(0,0);"
        "const width=Math.ceil(Math.max(document.documentElement.scrollWidth,document.body.scrollWidth,gridWidth+48));"
        "const height=Math.ceil(Math.max(document.documentElement.scrollHeight,document.body.scrollHeight));"
        "return {width,height};"
    "})()";
}

- (NSString *)restoreExportScript {
    return @"(() => {"
        "const state=window.__rhythmBoardExportState;if(!state)return;"
        "const restore=(element,value)=>{if(!element)return;if(value===null)element.removeAttribute('style');else element.setAttribute('style',value);};"
        "const frame=document.querySelector('.board-frame');const scroll=document.querySelector('.board-scroll');"
        "restore(frame,state.frameStyle);restore(scroll,state.scrollStyle);restore(document.body,state.bodyStyle);restore(document.documentElement,state.htmlStyle);"
        "document.getElementById('planweave-export-style')?.remove();"
        "if(scroll)scroll.scrollLeft=state.scrollLeft;window.scrollTo(state.windowX,state.windowY);delete window.__rhythmBoardExportState;"
    "})()";
}

- (void)restoreExportLayout {
    [self.webView evaluateJavaScript:[self restoreExportScript] completionHandler:nil];
}

- (NSData *)JPEGDataFromPDFData:(NSData *)pdfData error:(NSError **)error {
    PDFDocument *document = [[PDFDocument alloc] initWithData:pdfData];
    if (!document || document.pageCount == 0) {
        if (error) *error = [self exportErrorWithCode:4 description:@"生成的看板内容为空。"];
        return nil;
    }

    CGFloat maximumWidth = 0;
    CGFloat totalHeight = 0;
    NSMutableArray<NSValue *> *pageSizes = [NSMutableArray arrayWithCapacity:document.pageCount];
    for (NSUInteger index = 0; index < document.pageCount; index++) {
        PDFPage *page = [document pageAtIndex:index];
        NSSize size = [page boundsForBox:kPDFDisplayBoxMediaBox].size;
        [pageSizes addObject:[NSValue valueWithSize:size]];
        maximumWidth = MAX(maximumWidth, size.width);
        totalHeight += size.height;
    }

    if (maximumWidth <= 0 || totalHeight <= 0) {
        if (error) *error = [self exportErrorWithCode:5 description:@"无法计算看板图片尺寸。"];
        return nil;
    }

    const CGFloat maximumPixels = 60000000.0;
    CGFloat scale = MIN(2.0, sqrt(maximumPixels / (maximumWidth * totalHeight)));
    scale = MAX(0.1, scale);
    NSInteger pixelsWide = MAX(1, lround(maximumWidth * scale));
    NSInteger pixelsHigh = MAX(1, lround(totalHeight * scale));

    NSBitmapImageRep *bitmap = [[NSBitmapImageRep alloc]
        initWithBitmapDataPlanes:NULL
        pixelsWide:pixelsWide
        pixelsHigh:pixelsHigh
        bitsPerSample:8
        samplesPerPixel:4
        hasAlpha:YES
        isPlanar:NO
        colorSpaceName:NSCalibratedRGBColorSpace
        bitmapFormat:0
        bytesPerRow:0
        bitsPerPixel:0];
    if (!bitmap) {
        if (error) *error = [self exportErrorWithCode:6 description:@"图片尺寸过大，无法创建 JPG。"];
        return nil;
    }

    NSGraphicsContext *context = [NSGraphicsContext graphicsContextWithBitmapImageRep:bitmap];
    [NSGraphicsContext saveGraphicsState];
    [NSGraphicsContext setCurrentContext:context];
    context.imageInterpolation = NSImageInterpolationHigh;
    [NSColor.whiteColor setFill];
    NSRectFill(NSMakeRect(0, 0, pixelsWide, pixelsHigh));

    CGFloat currentY = pixelsHigh;
    for (NSUInteger index = 0; index < document.pageCount; index++) {
        PDFPage *page = [document pageAtIndex:index];
        NSSize pageSize = pageSizes[index].sizeValue;
        NSSize renderedSize = NSMakeSize(pageSize.width * scale, pageSize.height * scale);
        currentY -= renderedSize.height;
        NSImage *thumbnail = [page thumbnailOfSize:renderedSize forBox:kPDFDisplayBoxMediaBox];
        [thumbnail drawInRect:NSMakeRect(0, currentY, renderedSize.width, renderedSize.height)];
    }
    [context flushGraphics];
    [NSGraphicsContext restoreGraphicsState];

    return [bitmap representationUsingType:NSBitmapImageFileTypeJPEG
                                properties:@{NSImageCompressionFactor: @0.92}];
}

- (void)captureFullBoardToURL:(NSURL *)destinationURL {
    [self.webView evaluateJavaScript:[self prepareExportScript] completionHandler:^(id result, NSError *scriptError) {
        if (scriptError || ![result isKindOfClass:NSDictionary.class]) {
            [self restoreExportLayout];
            [self showExportError:scriptError ?: [self exportErrorWithCode:1 description:@"无法读取看板尺寸。"]];
            return;
        }

        NSDictionary *dimensions = (NSDictionary *)result;
        NSString *pageError = dimensions[@"error"];
        CGFloat width = [dimensions[@"width"] doubleValue];
        CGFloat height = [dimensions[@"height"] doubleValue];
        if (pageError.length > 0 || width <= 0 || height <= 0) {
            [self restoreExportLayout];
            [self showExportError:[self exportErrorWithCode:2 description:pageError ?: @"看板尺寸无效。"]];
            return;
        }

        WKPDFConfiguration *configuration = [[WKPDFConfiguration alloc] init];
        configuration.rect = CGRectMake(0, 0, width, height);
        [self.webView createPDFWithConfiguration:configuration completionHandler:^(NSData *pdfData, NSError *pdfError) {
            [self restoreExportLayout];
            if (pdfError || !pdfData) {
                [self showExportError:pdfError ?: [self exportErrorWithCode:3 description:@"无法生成看板快照。"]];
                return;
            }

            NSError *renderError = nil;
            NSData *jpegData = [self JPEGDataFromPDFData:pdfData error:&renderError];
            if (!jpegData || ![jpegData writeToURL:destinationURL options:NSDataWritingAtomic error:&renderError]) {
                [self showExportError:renderError ?: [self exportErrorWithCode:7 description:@"无法写入 JPG 文件。"]];
                return;
            }
        }];
    }];
}

- (void)exportBoardAsJPG:(id)sender {
    NSSavePanel *panel = NSSavePanel.savePanel;
    panel.title = @"导出看板为 JPG";
    panel.prompt = @"导出";
    panel.nameFieldLabel = @"文件名：";
    panel.allowedContentTypes = @[UTTypeJPEG];
    panel.allowsOtherFileTypes = NO;
    panel.canCreateDirectories = YES;

    NSDateFormatter *formatter = [[NSDateFormatter alloc] init];
    formatter.dateFormat = @"yyyy-MM-dd-HHmm";
    panel.nameFieldStringValue = [NSString stringWithFormat:@"PlanWeave-%@.jpg", [formatter stringFromDate:NSDate.date]];

    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
        if (result == NSModalResponseOK && panel.URL) {
            [self captureFullBoardToURL:panel.URL];
        }
    }];
}

- (void)showConnectionError:(NSError *)error {
    if (error.code == NSURLErrorCancelled) return;
    self.statusLabel.stringValue = @"暂时无法连接看板\n请检查网络后重新连接。你的事项仍保存在云端。";
    self.statusView.hidden = NO;
}

- (BOOL)shouldStayInsideApp:(NSURL *)url {
    NSString *scheme = url.scheme.lowercaseString;
    if ([scheme isEqualToString:@"about"] || [scheme isEqualToString:@"data"] || [scheme isEqualToString:@"blob"]) return YES;
    if (![scheme isEqualToString:@"http"] && ![scheme isEqualToString:@"https"]) return NO;

    NSString *host = url.host.lowercaseString;
    if (host.length == 0) return NO;

    return [host isEqualToString:@"127.0.0.1"] && url.port.integerValue == PlanWeaveLocalPort;
}

- (void)webView:(WKWebView *)webView didStartProvisionalNavigation:(WKNavigation *)navigation {
    self.statusView.hidden = YES;
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    self.statusView.hidden = YES;
}

- (void)webView:(WKWebView *)webView didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    [self showConnectionError:error];
}

- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    [self showConnectionError:error];
}

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    [webView reload];
}

- (void)webView:(WKWebView *)webView
    decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction
    decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = navigationAction.request.URL;
    if (!url) {
        decisionHandler(WKNavigationActionPolicyCancel);
        return;
    }

    if ((navigationAction.targetFrame && !navigationAction.targetFrame.mainFrame) || [self shouldStayInsideApp:url]) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }

    [NSWorkspace.sharedWorkspace openURL:url];
    decisionHandler(WKNavigationActionPolicyCancel);
}

- (WKWebView *)webView:(WKWebView *)webView
    createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration
    forNavigationAction:(WKNavigationAction *)navigationAction
    windowFeatures:(WKWindowFeatures *)windowFeatures {
    NSURL *url = navigationAction.request.URL;
    if (!url) return nil;

    if ([self shouldStayInsideApp:url]) {
        [webView loadRequest:navigationAction.request];
    } else {
        [NSWorkspace.sharedWorkspace openURL:url];
    }
    return nil;
}

- (void)webView:(WKWebView *)webView
    runJavaScriptAlertPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame
    completionHandler:(void (^)(void))completionHandler {
    NSAlert *alert = [[NSAlert alloc] init];
    alert.messageText = @"PlanWeave 提示";
    alert.informativeText = message;
    alert.alertStyle = NSAlertStyleInformational;
    [alert addButtonWithTitle:@"知道了"];
    [alert beginSheetModalForWindow:self.window completionHandler:^(__unused NSModalResponse returnCode) {
        completionHandler();
    }];
}

- (void)webView:(WKWebView *)webView
    runJavaScriptConfirmPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame
    completionHandler:(void (^)(BOOL result))completionHandler {
    BOOL isDeleteAction = [message hasPrefix:@"删除"];
    NSAlert *alert = [[NSAlert alloc] init];
    alert.messageText = isDeleteAction ? @"确认删除？" : @"确认操作？";
    alert.informativeText = message;
    alert.alertStyle = NSAlertStyleWarning;
    [alert addButtonWithTitle:isDeleteAction ? @"删除" : @"确认"];
    [alert addButtonWithTitle:@"取消"];
    alert.buttons.firstObject.hasDestructiveAction = isDeleteAction;
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse returnCode) {
        completionHandler(returnCode == NSAlertFirstButtonReturn);
    }];
}

@end

@interface AppDelegate : NSObject <NSApplicationDelegate>
@property(nonatomic, strong) BoardWindowController *boardWindowController;
@property(nonatomic, strong) PlanWeaveLocalServer *localServer;
@end

@implementation AppDelegate

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    self.localServer = [[PlanWeaveLocalServer alloc] init];
    NSError *serverError = nil;
    if (![self.localServer start:&serverError]) {
        NSAlert *alert = [[NSAlert alloc] init];
        alert.messageText = @"无法启动本地看板";
        alert.informativeText = serverError.localizedDescription ?: @"请重新安装 PlanWeave。";
        [alert runModal];
        [NSApp terminate:nil];
        return;
    }
    [self.localServer waitUntilReadyWithCompletion:^(BOOL ready) {
        if (!ready) {
            NSAlert *alert = [[NSAlert alloc] init];
            alert.messageText = @"无法启动本地看板";
            alert.informativeText = @"本地网页服务未能按时启动，请重新打开 PlanWeave。";
            [alert runModal];
            [NSApp terminate:nil];
            return;
        }
        self.boardWindowController = [[BoardWindowController alloc] init];
        [self configureMenu];
        [self.boardWindowController showWindow:nil];
        [self.boardWindowController.window center];
        [NSApp activateIgnoringOtherApps:YES];
    }];
}

- (void)applicationWillTerminate:(NSNotification *)notification {
    [self.localServer stop];
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender hasVisibleWindows:(BOOL)flag {
    if (!flag) [self.boardWindowController showWindow:nil];
    return YES;
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender {
    return YES;
}

- (void)configureMenu {
    NSMenu *mainMenu = [[NSMenu alloc] init];
    NSApp.mainMenu = mainMenu;

    NSMenuItem *appMenuItem = [[NSMenuItem alloc] init];
    [mainMenu addItem:appMenuItem];
    NSMenu *appMenu = [[NSMenu alloc] initWithTitle:RhythmBoardName];
    appMenuItem.submenu = appMenu;

    NSMenuItem *aboutItem = [[NSMenuItem alloc] initWithTitle:@"关于 PlanWeave"
                                                      action:@selector(orderFrontStandardAboutPanel:)
                                               keyEquivalent:@""];
    aboutItem.target = NSApp;
    [appMenu addItem:aboutItem];
    [appMenu addItem:NSMenuItem.separatorItem];

    NSMenuItem *quitItem = [[NSMenuItem alloc] initWithTitle:@"退出 PlanWeave"
                                                     action:@selector(terminate:)
                                              keyEquivalent:@"q"];
    quitItem.target = NSApp;
    [appMenu addItem:quitItem];

    NSMenuItem *fileMenuItem = [[NSMenuItem alloc] init];
    [mainMenu addItem:fileMenuItem];
    NSMenu *fileMenu = [[NSMenu alloc] initWithTitle:@"文件"];
    fileMenuItem.submenu = fileMenu;

    NSMenuItem *exportItem = [[NSMenuItem alloc] initWithTitle:@"导出看板为 JPG…"
                                                        action:@selector(exportBoardAsJPG:)
                                                 keyEquivalent:@"E"];
    exportItem.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagShift;
    exportItem.target = self.boardWindowController;
    [fileMenu addItem:exportItem];
    [fileMenu addItem:NSMenuItem.separatorItem];

    NSMenuItem *browserItem = [[NSMenuItem alloc] initWithTitle:@"在浏览器中打开"
                                                         action:@selector(openInBrowser:)
                                                  keyEquivalent:@""];
    browserItem.target = self.boardWindowController;
    [fileMenu addItem:browserItem];

    NSMenuItem *editMenuItem = [[NSMenuItem alloc] init];
    [mainMenu addItem:editMenuItem];
    NSMenu *editMenu = [[NSMenu alloc] initWithTitle:@"编辑"];
    editMenuItem.submenu = editMenu;

    NSArray<NSMenuItem *> *editItems = @[
        [[NSMenuItem alloc] initWithTitle:@"撤销" action:@selector(undo:) keyEquivalent:@"z"],
        [[NSMenuItem alloc] initWithTitle:@"重做" action:@selector(redo:) keyEquivalent:@"Z"]
    ];
    editItems[1].keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagShift;
    for (NSMenuItem *item in editItems) [editMenu addItem:item];
    [editMenu addItem:NSMenuItem.separatorItem];

    NSArray<NSMenuItem *> *clipboardItems = @[
        [[NSMenuItem alloc] initWithTitle:@"剪切" action:@selector(cut:) keyEquivalent:@"x"],
        [[NSMenuItem alloc] initWithTitle:@"复制" action:@selector(copy:) keyEquivalent:@"c"],
        [[NSMenuItem alloc] initWithTitle:@"粘贴" action:@selector(paste:) keyEquivalent:@"v"],
        [[NSMenuItem alloc] initWithTitle:@"全选" action:@selector(selectAll:) keyEquivalent:@"a"]
    ];
    for (NSMenuItem *item in clipboardItems) [editMenu addItem:item];

    NSMenuItem *navigationMenuItem = [[NSMenuItem alloc] init];
    [mainMenu addItem:navigationMenuItem];
    NSMenu *navigationMenu = [[NSMenu alloc] initWithTitle:@"浏览"];
    navigationMenuItem.submenu = navigationMenu;

    NSArray<NSMenuItem *> *items = @[
        [[NSMenuItem alloc] initWithTitle:@"刷新看板" action:@selector(reloadPage:) keyEquivalent:@"r"],
        [[NSMenuItem alloc] initWithTitle:@"后退" action:@selector(goBack:) keyEquivalent:@"["],
        [[NSMenuItem alloc] initWithTitle:@"前进" action:@selector(goForward:) keyEquivalent:@"]"]
    ];
    for (NSMenuItem *item in items) {
        item.target = self.boardWindowController;
        [navigationMenu addItem:item];
    }
    [navigationMenu addItem:NSMenuItem.separatorItem];

    NSMenuItem *searchItem = [[NSMenuItem alloc] initWithTitle:@"搜索事项"
                                                        action:@selector(focusBoardSearch:)
                                                 keyEquivalent:@"f"];
    searchItem.target = self.boardWindowController;
    [navigationMenu addItem:searchItem];
}

@end

#ifndef RHYTHM_BOARD_TESTING
int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSApplication *application = NSApplication.sharedApplication;
        [application setActivationPolicy:NSApplicationActivationPolicyRegular];
        AppDelegate *delegate = [[AppDelegate alloc] init];
        application.delegate = delegate;
        [application run];
    }
    return 0;
}
#endif
