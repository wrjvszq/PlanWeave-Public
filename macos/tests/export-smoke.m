#define RHYTHM_BOARD_TESTING 1
#import "../Sources/main.m"

static void ExportSmokeLog(NSString *message) {
    FILE *file = fopen("/private/tmp/planweave-export-smoke.log", "a");
    if (!file) return;
    fprintf(file, "%s\n", message.UTF8String);
    fclose(file);
}

@interface ExportSmokeController : BoardWindowController
@property(nonatomic, strong) NSURL *outputURL;
@property(nonatomic) BOOL exportStarted;
- (void)pollForExportAttempt:(NSInteger)attempt;
@end

@implementation ExportSmokeController

- (instancetype)init {
    self = [super init];
    if (self) {
        self.outputURL = [NSURL fileURLWithPath:@"/private/tmp/planweave-export-smoke.jpg"];
        [NSFileManager.defaultManager removeItemAtURL:self.outputURL error:nil];
    }
    return self;
}

- (void)loadBoard {
    ExportSmokeLog([NSString stringWithFormat:@"loadBoard webView=%@", self.webView]);
    NSString *html = @"<!doctype html><html><head><meta charset='utf-8'><style>"
        "*{box-sizing:border-box}html,body{margin:0;background:#eef2f6;font-family:-apple-system;color:#17202d}"
        ".topbar{height:64px;background:white;border-bottom:1px solid #d9e0e8;padding:20px;font-weight:700}"
        ".board-frame{padding:24px;width:680px}.board-scroll{width:620px;overflow:auto;border:1px solid #ccd5df;background:white}"
        ".board-grid{display:grid;grid-template-columns:240px repeat(5,280px);width:1640px}"
        ".cell{min-height:180px;padding:18px;border-right:1px solid #d9e0e8;border-bottom:1px solid #d9e0e8}"
        ".card{height:42px;margin-bottom:10px;padding:12px;border-radius:8px;background:#f7f8fb;box-shadow:0 2px 5px #ccd}"
        "</style></head><body><div class='topbar'>PlanWeave 导出测试</div><div class='board-frame'><div class='board-scroll'><div class='board-grid'>"
        "<div class='cell'>方向</div><div class='cell'>07</div><div class='cell'>08</div><div class='cell'>09</div><div class='cell'>10</div><div class='cell'>待排期</div>"
        "<div class='cell'>用户体验</div><div class='cell'><div class='card'>事项一</div></div><div class='cell'><div class='card'>事项二</div></div><div class='cell'></div><div class='cell'></div><div class='cell'></div>"
        "<div class='cell'>用户增长</div><div class='cell'></div><div class='cell'><div class='card'>事项三</div></div><div class='cell'></div><div class='cell'></div><div class='cell'></div>"
        "<div class='cell'>业务运营</div><div class='cell'></div><div class='cell'></div><div class='cell'><div class='card'>事项四</div></div><div class='cell'></div><div class='cell'></div>"
        "<div class='cell'>平台能力</div><div class='cell'></div><div class='cell'></div><div class='cell'></div><div class='cell'><div class='card'>事项五</div></div><div class='cell'></div>"
        "</div></div></div></body></html>";
    [self.webView loadHTMLString:html baseURL:nil];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(2 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        ExportSmokeLog([NSString stringWithFormat:@"after 2s loading=%d URL=%@ progress=%.2f", self.webView.loading, self.webView.URL, self.webView.estimatedProgress]);
    });
}

- (void)showExportError:(NSError *)error {
    ExportSmokeLog([NSString stringWithFormat:@"export error: %@", error.localizedDescription]);
    fprintf(stderr, "export failed: %s\n", error.localizedDescription.UTF8String);
    exit(2);
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    [super webView:webView didFinishNavigation:navigation];
    if (self.exportStarted) return;
    ExportSmokeLog(@"didFinishNavigation");
    self.exportStarted = YES;
    [self captureFullBoardToURL:self.outputURL];
    [self pollForExportAttempt:0];
}

- (void)webView:(WKWebView *)webView didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    [self showExportError:error];
}

- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    [self showExportError:error];
}

- (void)pollForExportAttempt:(NSInteger)attempt {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.25 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        if ([NSFileManager.defaultManager fileExistsAtPath:self.outputURL.path]) {
            NSData *imageData = [NSData dataWithContentsOfURL:self.outputURL];
            NSBitmapImageRep *image = [[NSBitmapImageRep alloc] initWithData:imageData];
            if (!image || image.pixelsWide < 1500 || image.pixelsHigh < 700) {
                ExportSmokeLog(@"invalid image");
                fprintf(stderr, "export image is invalid or incomplete\n");
                exit(3);
            }
            printf("export smoke test passed: %ldx%ld\n", (long)image.pixelsWide, (long)image.pixelsHigh);
            ExportSmokeLog([NSString stringWithFormat:@"passed: %ldx%ld", (long)image.pixelsWide, (long)image.pixelsHigh]);
            exit(0);
        }
        if (attempt >= 60) {
            ExportSmokeLog(@"export timed out");
            fprintf(stderr, "export timed out\n");
            exit(4);
        }
        [self pollForExportAttempt:attempt + 1];
    });
}

@end

@interface ExportSmokeDelegate : NSObject <NSApplicationDelegate>
@property(nonatomic, strong) ExportSmokeController *controller;
@end


@implementation ExportSmokeDelegate
- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    ExportSmokeLog(@"applicationDidFinishLaunching");
    self.controller = [[ExportSmokeController alloc] init];
    [self.controller showWindow:nil];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(20 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        ExportSmokeLog(@"global timeout");
        exit(5);
    });
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        remove("/private/tmp/planweave-export-smoke.log");
        NSApplication *application = NSApplication.sharedApplication;
        [application setActivationPolicy:NSApplicationActivationPolicyAccessory];
        ExportSmokeDelegate *delegate = [[ExportSmokeDelegate alloc] init];
        application.delegate = delegate;
        [application run];
    }
    return 0;
}
